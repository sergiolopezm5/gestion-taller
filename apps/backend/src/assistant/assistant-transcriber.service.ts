import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { VoiceSttProvider } from '@prisma/client';
import { AiSettingsService } from '../ai/ai-settings.service';
import { AiProviderError, STT_VOCABULARY_HINT } from '../ai/ai.types';
import {
  AssistantSettingsService,
  STT_LABELS,
  SttResolution,
} from './assistant-settings.service';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { ASSISTANT_LIMITS } from './lib/assistant-limits';
import { buildSilentWav } from './lib/audio';
import { STT_ERROR_MESSAGES, sttHttpException } from './lib/stt-errors';

/** Tiempo máximo de espera del proveedor de voz a texto (spec: 20 s). */
const STT_TIMEOUT_MS = 20_000;

/** STT de nube listo para llamar: proveedor, modelo y clave ya resueltos. */
export interface CloudStt {
  provider: Exclude<VoiceSttProvider, 'BROWSER'>;
  model: string;
  apiKey: string;
}

export interface SttTestResult {
  ok: boolean;
  provider: VoiceSttProvider;
  message: string;
}

/**
 * Voz a texto en la nube con el proveedor efectivo del taller (D-094). El audio llega como
 * `Buffer` y solo se pasa al proveedor: no se escribe en disco, en la BD ni en los logs, y los
 * fallos se registran solo con el taller y el tipo de error.
 */
@Injectable()
export class AssistantTranscriberService {
  private readonly logger = new Logger(AssistantTranscriberService.name);

  constructor(
    private readonly settings: AssistantSettingsService,
    private readonly aiSettings: AiSettingsService,
    private readonly limiter: AssistantRateLimiterService,
  ) {}

  /** Convierte la resolución en un STT usable o explica en español qué falta (400). */
  requireCloud(stt: SttResolution): CloudStt {
    if (!stt.voiceAiAllowed)
      throw new BadRequestException(
        'La voz a texto en la nube no está incluida en el plan del taller: dicta con el navegador o escribe la orden',
      );
    if (stt.effective === VoiceSttProvider.BROWSER)
      throw new BadRequestException(
        'El taller usa el dictado del navegador: envía el texto, no el audio',
      );
    if (!stt.apiKey)
      throw new BadRequestException(
        `Falta la clave de voz a texto de ${STT_LABELS[stt.effective]}. Un administrador puede añadirla en Ajustes > Asistente`,
      );
    return {
      provider: stt.effective,
      model: stt.model ?? '',
      apiKey: stt.apiKey,
    };
  }

  /** STT de nube del taller para una petición con audio (400 si no hay). */
  async resolveCloud(tenantId: string): Promise<CloudStt> {
    return this.requireCloud(await this.settings.resolveStt(tenantId));
  }

  /** Transcribe. Errores del proveedor → excepciones HTTP con el mensaje del spec. */
  async transcribe(
    tenantId: string,
    stt: CloudStt,
    audio: { data: Buffer; mimeType: string },
  ): Promise<string> {
    try {
      const { text } = await this.aiSettings
        .sttFor(stt.provider)
        .transcribe(
          audio,
          { language: 'es', vocabularyHint: STT_VOCABULARY_HINT },
          { apiKey: stt.apiKey, model: stt.model, timeoutMs: STT_TIMEOUT_MS },
        );
      const clean = text
        .trim()
        .slice(0, ASSISTANT_LIMITS.MAX_TRANSCRIPT_LENGTH);
      if (!clean) throw new AiProviderError('Transcripción vacía', 'EMPTY');
      return clean;
    } catch (error) {
      const kind =
        error instanceof AiProviderError ? error.kind : 'BAD_RESPONSE';
      this.logger.warn(
        `Fallo de voz a texto (${stt.provider}) en el taller ${tenantId} (${kind})`,
      );
      throw sttHttpException(kind);
    }
  }

  /**
   * Prueba la clave de voz a texto con un WAV de silencio generado en memoria. `EMPTY`
   * cuenta como éxito: el proveedor aceptó la clave y no entendió nada, que es lo esperado.
   */
  async testConnection(
    tenantId: string,
    userId: string,
  ): Promise<SttTestResult> {
    const stt = await this.settings.resolveStt(tenantId);
    if (!stt.voiceAiAllowed)
      return {
        ok: false,
        provider: stt.effective,
        message:
          'La voz a texto en la nube no está incluida en el plan del taller',
      };
    if (stt.effective === VoiceSttProvider.BROWSER)
      return {
        ok: false,
        provider: stt.effective,
        message:
          'El taller usa el dictado del navegador: no hay clave que probar',
      };
    if (!stt.apiKey)
      return {
        ok: false,
        provider: stt.effective,
        message: `Falta la clave de voz a texto de ${STT_LABELS[stt.effective]}`,
      };

    const release = this.limiter.acquire(tenantId, userId);
    const label = STT_LABELS[stt.effective];
    try {
      await this.aiSettings.sttFor(stt.effective).transcribe(
        { data: buildSilentWav(1), mimeType: 'audio/wav' },
        { language: 'es' },
        {
          apiKey: stt.apiKey,
          model: stt.model ?? '',
          timeoutMs: STT_TIMEOUT_MS,
          maxAttempts: 1,
        },
      );
    } catch (error) {
      if (!(error instanceof AiProviderError) || error.kind !== 'EMPTY') {
        const kind =
          error instanceof AiProviderError ? error.kind : 'BAD_RESPONSE';
        this.logger.warn(
          `Prueba de voz a texto (${stt.effective}) fallida en el taller ${tenantId} (${kind})`,
        );
        return {
          ok: false,
          provider: stt.effective,
          message: STT_ERROR_MESSAGES[kind],
        };
      }
    } finally {
      release();
    }
    return {
      ok: true,
      provider: stt.effective,
      message: `La clave de voz a texto de ${label} funciona`,
    };
  }
}
