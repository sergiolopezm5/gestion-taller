import { Injectable, Logger } from '@nestjs/common';
import { AiSettingsService } from '../ai/ai-settings.service';
import { AiErrorKind, AiProviderError } from '../ai/ai.types';
import { replaceSpokenEmails } from './lib/spoken-email';
import { replaceSpokenPhones } from './lib/spoken-phone';
import { tokenizePersonalData } from '../estimations/lib/job-text';
import { AssistantSettingsService } from './assistant-settings.service';
import {
  ParsedAssistantAction,
  parseAssistantActions,
} from './lib/assistant-actions.parser';
import {
  ASSISTANT_SYSTEM_PROMPT,
  PriorActionHint,
  buildAssistantUserPrompt,
} from './lib/assistant-prompt';
import {
  NOTICE_AI_NOT_CONFIGURED,
  NOTICE_NOT_IN_PLAN,
  NOTICE_NOT_UNDERSTOOD,
  NOTICE_ONLY_CLOCKS,
} from './lib/assistant-notices';
import { AssistantActionType } from './lib/assistant.types';
import { parseClockCommand } from './lib/clock-parser';
import {
  extractPlate,
  findNonStandardPlates,
  normalizePlate,
  replaceSpokenPlates,
} from './lib/spoken-plate';

/** Tiempo máximo de espera de la IA (spec: 20 s). */
const LLM_TIMEOUT_MS = 20_000;
const LLM_MAX_OUTPUT_TOKENS = 1024;

/** Acción interpretada, todavía sin resolver contra la BD. `input` es lo que se guarda en el borrador. */
export interface InterpretedAction {
  type: AssistantActionType;
  input: Record<string, unknown>;
}

export interface Interpretation {
  actions: InterpretedAction[];
  notUnderstood: string[];
  notice: string | null;
  /** El texto pasó por el LLM (aunque fallara). */
  usedAi: boolean;
  /** El LLM falló (clave, cuota, tiempo, respuesta inválida): `notice` dice por qué. */
  failed: boolean;
}

export interface InterpretOptions {
  /** Borrador anterior resumido como pistas (sin ids ni nombres), para "Volver a hablar". */
  previous?: PriorActionHint[];
}

const FAILURE_NOTICE: Partial<Record<AiErrorKind, string>> = {
  AUTH: 'La clave de la IA que interpreta la frase no es válida',
  QUOTA:
    'Se agotó la cuota de la IA que interpreta la frase; inténtalo más tarde',
  TIMEOUT: 'La IA que interpreta la frase tardó demasiado',
  NETWORK: 'No se pudo contactar con la IA que interpreta la frase',
  UNAVAILABLE:
    'La IA que interpreta la frase no está disponible ahora mismo (servicio saturado). Inténtalo en un momento o cambia de proveedor en Ajustes',
  BAD_RESPONSE:
    'La IA que interpreta la frase no devolvió una respuesta que se pueda usar',
};

function failureNotice(error: unknown): string {
  const reason =
    error instanceof AiProviderError
      ? (FAILURE_NOTICE[error.kind] ?? 'No se pudo usar la IA del taller')
      : 'No se pudo usar la IA del taller';
  return `${reason}. Puedes editar el texto y volver a intentarlo.`;
}

function describe(action: ParsedAssistantAction): string {
  switch (action.type) {
    case 'ADD_MATERIAL':
      return action.query;
    case 'ADD_LABOR':
    case 'CLOCK_START':
      return action.jobHint ?? action.type;
    case 'CREATE_WORK_ORDER':
    case 'CREATE_APPOINTMENT':
    case 'ADD_APPOINTMENT_JOBS':
      return action.jobs[0]?.name ?? action.type;
    default:
      return action.type;
  }
}

/**
 * D-098: un fichaje va solo, `CREATE_WORK_ORDER` y `CREATE_APPOINTMENT` van solas y MO y material pueden ir juntos.
 * Decide la primera acción; lo que no entra en su grupo pasa a `notUnderstood`.
 */
export function composeActions(actions: ParsedAssistantAction[]): {
  kept: ParsedAssistantAction[];
  dropped: ParsedAssistantAction[];
} {
  if (actions.length === 0) return { kept: [], dropped: [] };
  const first = actions[0].type;
  if (first === 'ADD_LABOR' || first === 'ADD_MATERIAL') {
    return {
      kept: actions.filter(
        (a) => a.type === 'ADD_LABOR' || a.type === 'ADD_MATERIAL',
      ),
      dropped: actions.filter(
        (a) => a.type !== 'ADD_LABOR' && a.type !== 'ADD_MATERIAL',
      ),
    };
  }
  return { kept: [actions[0]], dropped: actions.slice(1) };
}

/**
 * Interpreta un texto (escrito o ya transcrito) y devuelve las acciones sin resolver.
 * Primero el analizador de fichajes (sin IA); si no entiende y el taller tiene la feature y un
 * LLM configurado, el LLM, que solo recibe el texto tokenizado: ni ids, ni nombres de
 * usuarios, ni datos de la BD. Reutilizable por `redictate`.
 */
@Injectable()
export class AssistantInterpreterService {
  private readonly logger = new Logger(AssistantInterpreterService.name);

  constructor(
    private readonly settings: AssistantSettingsService,
    private readonly aiSettings: AiSettingsService,
  ) {}

  async interpret(
    tenantId: string,
    text: string,
    options: InterpretOptions = {},
  ): Promise<Interpretation> {
    const clock = parseClockCommand(text);
    if (clock.action) {
      return {
        actions: [
          {
            type: clock.action.type,
            input: {
              plateHint: clock.action.plateHint,
              digitsHint: clock.action.digitsHint,
              jobHint: clock.action.jobHint,
            },
          },
        ],
        notUnderstood: [],
        notice: null,
        usedAi: false,
        failed: false,
      };
    }

    const none = (
      notice: string,
      usedAi = false,
      failed = false,
    ): Interpretation => ({
      actions: [],
      notUnderstood: [text.slice(0, 120)],
      notice,
      usedAi,
      failed,
    });

    if (!(await this.settings.isVoiceAiAllowed(tenantId)))
      return none(
        clock.mentionsAiActions ? NOTICE_NOT_IN_PLAN : NOTICE_ONLY_CLOCKS,
      );
    const config = await this.aiSettings.resolve(tenantId);
    if (!config) return none(NOTICE_AI_NOT_CONFIGURED);

    // Normalizar y después tokenizar: la matrícula dictada con palabras ("uno dos tres cuatro
    // be ce de") y el teléfono dictado ("seis cero cero ...") pasan a su forma escrita para que
    // salgan como [MATRICULA_n] y [TELEFONO_n] y no en claro. El nombre ([NOMBRE_n]) lo detecta
    // la propia tokenización.
    // Matrícula sin formato español («vehículo 7777 AA»): también se tokeniza, y si el LLM no
    // la devuelve se usa la detectada en local.
    const cleaned = replaceSpokenEmails(
      replaceSpokenPlates(replaceSpokenPhones(text)),
    );
    const nonStandard = findNonStandardPlates(cleaned);
    const { text: userPrompt, map } = tokenizePersonalData(
      buildAssistantUserPrompt(cleaned, options.previous),
      nonStandard,
    );
    let parsed: ReturnType<typeof parseAssistantActions>;
    try {
      const raw = await this.aiSettings.llmFor(config.provider).completeJson(
        {
          system: ASSISTANT_SYSTEM_PROMPT,
          user: userPrompt,
          temperature: 0,
          maxOutputTokens: LLM_MAX_OUTPUT_TOKENS,
        },
        { ...config, timeoutMs: LLM_TIMEOUT_MS },
      );
      parsed = parseAssistantActions(raw, map);
    } catch (error) {
      // Solo el tipo de fallo: nunca el texto, la transcripción ni la respuesta de la IA.
      this.logger.warn(
        `Fallo de la IA del asistente en el taller ${tenantId} (${error instanceof AiProviderError ? error.kind : 'error'})`,
      );
      return none(failureNotice(error), true, true);
    }

    const { kept, dropped } = composeActions(parsed.actions);
    const notUnderstood = [
      ...dropped.map((a) => describe(a).slice(0, 120)),
      ...parsed.notUnderstood,
    ].slice(0, 10);

    // La matrícula dicha con palabras ("uno dos tres cuatro be ce de") no se tokeniza: se
    // resuelve en local con el normalizador determinista si el LLM no devolvió marcador.
    const spoken = extractPlate(text);
    const rawPlate =
      parsed.plate && nonStandard.includes(parsed.plate)
        ? parsed.plate
        : !parsed.plate && !spoken.plate && nonStandard.length === 1
          ? nonStandard[0]
          : null;
    const plate = rawPlate
      ? normalizePlate(rawPlate)
      : parsed.plate
        ? normalizePlate(parsed.plate)
        : spoken.plate;
    const digits = plate ? null : spoken.digits;
    const actions = kept.map((a) =>
      this.toInterpreted(a, plate, digits, rawPlate),
    );

    return {
      actions,
      notUnderstood,
      notice: actions.length === 0 ? NOTICE_NOT_UNDERSTOOD : null,
      usedAi: true,
      failed: false,
    };
  }

  private toInterpreted(
    action: ParsedAssistantAction,
    plateHint: string | null,
    digitsHint: string | null,
    plateText: string | null = null,
  ): InterpretedAction {
    const { type, ...fields } = action;
    return {
      type,
      input: {
        plateHint,
        digitsHint,
        ...(plateText
          ? { plateText: plateText.replace(/-/g, ' ').trim() }
          : {}),
        ...fields,
      },
    };
  }
}
