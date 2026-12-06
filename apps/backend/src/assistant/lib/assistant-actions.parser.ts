import { AiProviderError } from '../../ai/ai.types';
import {
  DNI_TOKEN,
  EMAIL,
  PHONE_TOKEN,
  PLATE,
  PersonalDataMap,
  isPersonalDataMarker,
  reinjectPersonalData,
} from '../../estimations/lib/job-text';
import { ASSISTANT_ACTION_TYPES, AssistantActionType } from './assistant.types';
import {
  SpokenTarget,
  SettableStatus,
  asSettableStatus,
  parseSpokenTarget,
} from './appointment-target';
import { SpokenWhen, parseSpokenWhen } from './spoken-date';

export const ASSISTANT_UNITS = [
  'ud',
  'L',
  'ml',
  'cl',
  'kg',
  'g',
  'm',
  'cm',
  'mm',
] as const;
export type AssistantUnit = (typeof ASSISTANT_UNITS)[number];

const MAX_ACTIONS = 10;
const MAX_JOBS = 10;
const MAX_NOT_UNDERSTOOD = 10;
const TEXT_MAX = 120;
/** Límite de marca y modelo del vehículo temporal (el mismo del DTO). */
const VEHICLE_TEXT_MAX = 60;
const NOTE_MAX = 300;
const MINUTES_MAX = 2400;
const QUANTITY_MAX = 9999;

export interface ParsedJob {
  name: string;
  minutes: number | null;
  /**
   * Fragmento literal de la frase que dijo el LLM (T-0027a). Solo sirve para calcular la posición
   * del trabajo en la frase: el intérprete lo quita antes de guardar la acción.
   */
  quote?: string;
}

/** `quote` por texto libre de la acción (claves cerradas); nunca se guarda, solo localiza. */
export interface ParsedQuotes {
  jobHint?: string;
  query?: string;
  note?: string;
  mechanicHint?: string;
}

/** Contacto dictado ("a nombre de Luis, teléfono 600…"): ya reinyectado y acotado. */
export interface ParsedContact {
  name: string | null;
  phone: string | null;
}

/** Marca y modelo dictados del vehículo sin ficha: texto plano, una línea y acotado. */
export interface ParsedVehicle {
  brand: string | null;
  model: string | null;
}

/** Acción validada del esquema v1, con los textos ya reinyectados. Nunca lleva ids. */
export type ParsedAssistantAction = ParsedActionBody & {
  /** Fragmentos literales de la frase para localizar los textos libres (opcional, T-0027a). */
  quotes?: ParsedQuotes;
};

type ParsedActionBody =
  | { type: 'CLOCK_START'; jobHint: string | null }
  | { type: 'CLOCK_STOP' }
  | {
      type: 'ADD_LABOR';
      jobHint: string | null;
      minutes: number | null;
      note: string | null;
    }
  | {
      type: 'ADD_MATERIAL';
      query: string;
      quantity: number | null;
      unit: AssistantUnit | null;
      jobHint: string | null;
    }
  | {
      type: 'CREATE_WORK_ORDER';
      jobs: ParsedJob[];
      note: string | null;
      /** Solo si se dictó (nombre o teléfono). */
      contact?: ParsedContact;
      /** Solo si se dictó marca o modelo del vehículo. */
      vehicle?: ParsedVehicle;
    }
  | {
      type: 'CREATE_APPOINTMENT';
      jobs: ParsedJob[];
      /** `null` si el LLM no dio un `when` coherente: el resolutor pregunta cuándo. */
      when: SpokenWhen | null;
      contact: ParsedContact | null;
      vehicle: ParsedVehicle | null;
      mechanicHint: string | null;
      note: string | null;
    }
  /** Las cuatro acciones sobre una cita existente: nunca llevan ids; la cita se localiza en local. */
  | {
      type: 'RESCHEDULE_APPOINTMENT';
      target: SpokenTarget | null;
      /** Nuevo momento; `null` si el LLM no dio uno coherente (el resolutor pregunta). */
      when: SpokenWhen | null;
      mechanicHint: string | null;
    }
  | {
      type: 'SET_APPOINTMENT_STATUS';
      target: SpokenTarget | null;
      status: SettableStatus;
    }
  | {
      type: 'ADD_APPOINTMENT_JOBS';
      target: SpokenTarget | null;
      jobs: ParsedJob[];
    }
  | {
      type: 'ASSIGN_APPOINTMENT_MECHANIC';
      target: SpokenTarget | null;
      mechanicHint: string;
    };

export interface ParsedAssistantOutput {
  /** Matrícula original (reinyectada) del marcador, o null. */
  plate: string | null;
  actions: ParsedAssistantAction[];
  notUnderstood: string[];
}

type Json = Record<string, unknown>;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f\u2028\u2029]+/g;
const PLATE_MARKER = /^\[MATRICULA_\d+\]$/;
const NAME_MARKER = /^\[NOMBRE_\d+\]$/;
const LEFTOVER_MARKER = /\[[A-ZÁÉÍÓÚ]+_\d+\]/;
/** En un `quote`, cualquier forma de marcador (minúsculas, sin corchetes): se descarta entero. */
const QUOTE_MARKER = /\[?\s*[A-ZÁÉÍÓÚ]+_\d+\s*\]?/i;
/** Espacios literales, no `\s`: un teléfono no lleva saltos de línea ni tabuladores. */
export const PHONE_SHAPE = /^\+?[\d ().-]{6,30}$/;
const MECHANIC_HINT_MAX = 60;

const isObject = (v: unknown): v is Json =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Texto de una sola línea, sin caracteres de control y acotado; null si queda vacío. */
function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const flat = value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  return flat ? flat.slice(0, max) : null;
}

function asMinutes(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MINUTES_MAX
    ? value
    : null;
}

function asQuantity(value: unknown): number | null {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d+([.,]\d+)?$/.test(value.trim())
        ? Number(value.trim().replace(',', '.'))
        : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > QUANTITY_MAX) return null;
  const rounded = Math.round(n * 1000) / 1000;
  return rounded > 0 ? rounded : null;
}

function asUnit(value: unknown): AssistantUnit | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  return (
    ASSISTANT_UNITS.find((u) => u === v) ??
    ASSISTANT_UNITS.find((u) => u.toLowerCase() === v.toLowerCase()) ??
    null
  );
}

/** Extrae el JSON como `parseAiJobs`: sin vallas de código, del primer `{` al último `}`. */
function extractJson(raw: string): unknown {
  const stripped = (raw ?? '').replace(/```(?:json)?/gi, '');
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start < 0 || end <= start)
    throw new AiProviderError('La IA no devolvió JSON', 'BAD_RESPONSE');
  try {
    return JSON.parse(stripped.slice(start, end + 1));
  } catch {
    throw new AiProviderError('La IA devolvió un JSON roto', 'BAD_RESPONSE');
  }
}

/** Descripción corta de una entrada rechazada, para `notUnderstood`. */
function describeRejected(entry: unknown): string | null {
  if (typeof entry === 'string') return cleanText(entry, TEXT_MAX);
  if (!isObject(entry)) return null;
  return (
    cleanText(entry.jobHint, TEXT_MAX) ??
    cleanText(entry.query, TEXT_MAX) ??
    cleanText(entry.note, TEXT_MAX) ??
    cleanText(entry.type, TEXT_MAX)
  );
}

/**
 * `quote` del LLM: el fragmento literal de la frase donde está un dato, solo para que el backend
 * calcule su posición. Se descarta si pasa de 120 caracteres, lleva un marcador (`[MATRICULA_1]`,
 * `[NOMBRE_2]`…) o parece un dato personal (matrícula, teléfono, correo o DNI): esos se localizan
 * en local. La posición nunca la da el LLM.
 */
function parseQuote(value: unknown): string | null {
  const text = cleanText(value, TEXT_MAX + 1);
  if (!text || text.length > TEXT_MAX) return null;
  if (QUOTE_MARKER.test(text) || looksPersonal(text)) return null;
  return text;
}

function looksPersonal(text: string): boolean {
  const fresh = (re: RegExp) =>
    new RegExp(re.source, re.flags.replace('g', ''));
  return (
    fresh(PLATE).test(text) ||
    fresh(EMAIL).test(text) ||
    fresh(DNI_TOKEN).test(text) ||
    fresh(PHONE_TOKEN).test(text) ||
    (text.match(/\d/g) ?? []).length >= 7
  );
}

const QUOTE_KEYS = ['jobHint', 'query', 'note', 'mechanicHint'] as const;

/** `quotes` de una acción: solo las claves cerradas, cada una validada con `parseQuote`. */
function parseQuotes(value: unknown): ParsedQuotes | undefined {
  if (!isObject(value)) return undefined;
  const quotes: ParsedQuotes = {};
  for (const key of QUOTE_KEYS) {
    const quote = parseQuote(value[key]);
    if (quote) quotes[key] = quote;
  }
  return Object.keys(quotes).length > 0 ? quotes : undefined;
}

function parseJobs(value: unknown): ParsedJob[] {
  if (!Array.isArray(value)) return [];
  const jobs: ParsedJob[] = [];
  for (const entry of value) {
    if (jobs.length >= MAX_JOBS) break;
    const raw = isObject(entry) ? entry.name : entry;
    const name = cleanText(raw, TEXT_MAX);
    if (!name) continue;
    const quote = isObject(entry) ? parseQuote(entry.quote) : null;
    jobs.push({
      name,
      minutes: isObject(entry) ? asMinutes(entry.minutes) : null,
      ...(quote ? { quote } : {}),
    });
  }
  return jobs;
}

/**
 * Contacto del esquema: solo `name` y `phone`, textos cortos. Un marcador que no emitió el
 * backend (`[NOMBRE_9]`), un nombre que no es un marcador o un teléfono que no lo parece se descartan. Se reinyecta aquí mismo:
 * el valor ya validado es el que se guarda.
 */
function parseContact(
  value: unknown,
  map: PersonalDataMap,
): ParsedContact | null {
  if (!isObject(value)) return null;
  const rawName = cleanText(value.name, TEXT_MAX);
  const rawPhone = cleanText(value.phone, 40);
  // El nombre solo vale si es un marcador `[NOMBRE_n]` que emitió el backend: un nombre que el
  // LLM escribe por su cuenta (inventado o deducido) se descarta (SEC-29).
  const name =
    rawName && NAME_MARKER.test(rawName) && isPersonalDataMarker(rawName, map)
      ? reinjectPersonalData(rawName, map)
          .replace(/\s+/g, ' ')
          .slice(0, TEXT_MAX)
      : null;
  const phone = rawPhone ? reinjectPersonalData(rawPhone, map).trim() : null;
  const cleanName = name && !LEFTOVER_MARKER.test(name) ? name : null;
  const cleanPhone =
    phone && PHONE_SHAPE.test(phone) && phone.replace(/\D/g, '').length >= 6
      ? phone.slice(0, 30)
      : null;
  return cleanName || cleanPhone
    ? { name: cleanName, phone: cleanPhone }
    : null;
}

/**
 * Marca y modelo del vehículo: texto libre corto (no son datos personales). Un valor con un marcador
 * sin reinyectar (`[NOMBRE_1]`) se descarta.
 */
function parseVehicle(value: unknown): ParsedVehicle | null {
  if (!isObject(value)) return null;
  const pick = (raw: unknown) => {
    const text = cleanText(raw, VEHICLE_TEXT_MAX);
    return text && !LEFTOVER_MARKER.test(text) ? text : null;
  };
  const brand = pick(value.brand);
  const model = pick(value.model);
  return brand || model ? { brand, model } : null;
}

function parseAction(
  entry: unknown,
  map: PersonalDataMap,
): ParsedAssistantAction | null {
  const body = parseActionBody(entry, map);
  if (!body || !isObject(entry)) return body;
  const quotes = parseQuotes(entry.quotes);
  return quotes ? { ...body, quotes } : body;
}

function parseActionBody(
  entry: unknown,
  map: PersonalDataMap,
): ParsedActionBody | null {
  if (!isObject(entry)) return null;
  const type = entry.type;
  if (
    typeof type !== 'string' ||
    !(ASSISTANT_ACTION_TYPES as readonly string[]).includes(type)
  )
    return null;
  switch (type as AssistantActionType) {
    case 'CLOCK_START':
      return {
        type: 'CLOCK_START',
        jobHint: cleanText(entry.jobHint, TEXT_MAX),
      };
    case 'CLOCK_STOP':
      return { type: 'CLOCK_STOP' };
    case 'ADD_LABOR':
      return {
        type: 'ADD_LABOR',
        jobHint: cleanText(entry.jobHint, TEXT_MAX),
        minutes: asMinutes(entry.minutes),
        note: cleanText(entry.note, TEXT_MAX),
      };
    case 'ADD_MATERIAL': {
      const query = cleanText(entry.query, TEXT_MAX);
      if (!query) return null;
      return {
        type: 'ADD_MATERIAL',
        query,
        quantity: asQuantity(entry.quantity),
        unit: asUnit(entry.unit),
        jobHint: cleanText(entry.jobHint, TEXT_MAX),
      };
    }
    case 'CREATE_WORK_ORDER': {
      const contact = parseContact(entry.contact, map);
      const vehicle = parseVehicle(entry.vehicle);
      return {
        type: 'CREATE_WORK_ORDER',
        jobs: parseJobs(entry.jobs),
        note: cleanText(entry.note, NOTE_MAX),
        ...(contact ? { contact } : {}),
        ...(vehicle ? { vehicle } : {}),
      };
    }
    case 'CREATE_APPOINTMENT':
      return {
        type: 'CREATE_APPOINTMENT',
        jobs: parseJobs(entry.jobs),
        // Solo `mode`, `day`, `time` y `partOfDay`; nada de fechas absolutas ni ISO.
        when: parseSpokenWhen(entry.when),
        contact: parseContact(entry.contact, map),
        vehicle: parseVehicle(entry.vehicle),
        mechanicHint: cleanText(entry.mechanicHint, MECHANIC_HINT_MAX),
        note: cleanText(entry.note, NOTE_MAX),
      };
    case 'RESCHEDULE_APPOINTMENT':
    case 'SET_APPOINTMENT_STATUS':
    case 'ADD_APPOINTMENT_JOBS':
    case 'ASSIGN_APPOINTMENT_MECHANIC':
      return parseExistingAppointmentAction(type as ExistingType, entry);
  }
}

type ExistingType =
  | 'RESCHEDULE_APPOINTMENT'
  | 'SET_APPOINTMENT_STATUS'
  | 'ADD_APPOINTMENT_JOBS'
  | 'ASSIGN_APPOINTMENT_MECHANIC';

/**
 * Acciones sobre una cita existente. Solo se leen los campos del esquema (un `appointmentId`,
 * `id` o cualquier otro campo del LLM se ignora). Se descarta la acción entera si falta lo que
 * la define: estado fuera de CANCELLED/NO_SHOW/SCHEDULED («borrar», COMPLETED, CONFIRMED…),
 * `target` roto (ignorarlo ampliaría la búsqueda a otras citas), trabajos o mecánico vacíos.
 */
function parseExistingAppointmentAction(
  type: ExistingType,
  entry: Json,
): ParsedActionBody | null {
  const parsedTarget = parseSpokenTarget(entry.target);
  if (!parsedTarget.ok) return null;
  const target = parsedTarget.target;
  switch (type) {
    case 'RESCHEDULE_APPOINTMENT':
      return {
        type,
        target,
        when: parseSpokenWhen(entry.when),
        mechanicHint: cleanText(entry.mechanicHint, MECHANIC_HINT_MAX),
      };
    case 'SET_APPOINTMENT_STATUS': {
      const status = asSettableStatus(entry.status);
      return status ? { type, target, status } : null;
    }
    case 'ADD_APPOINTMENT_JOBS': {
      const jobs = parseJobs(entry.jobs);
      return jobs.length > 0 ? { type, target, jobs } : null;
    }
    case 'ASSIGN_APPOINTMENT_MECHANIC': {
      const mechanicHint = cleanText(entry.mechanicHint, MECHANIC_HINT_MAX);
      return mechanicHint ? { type, target, mechanicHint } : null;
    }
  }
}

/** Reinyecta los datos personales en un texto ya validado, sin pasar del límite. */
function reinject(
  value: string | null,
  map: PersonalDataMap,
  max: number,
): string | null {
  if (value === null) return null;
  return reinjectPersonalData(value, map).slice(0, max);
}

function reinjectAction(
  action: ParsedAssistantAction,
  map: PersonalDataMap,
): ParsedAssistantAction {
  switch (action.type) {
    case 'CLOCK_START':
      return { ...action, jobHint: reinject(action.jobHint, map, TEXT_MAX) };
    case 'ADD_LABOR':
      return {
        ...action,
        jobHint: reinject(action.jobHint, map, TEXT_MAX),
        note: reinject(action.note, map, TEXT_MAX),
      };
    case 'ADD_MATERIAL':
      return {
        ...action,
        query: reinject(action.query, map, TEXT_MAX) ?? action.query,
        jobHint: reinject(action.jobHint, map, TEXT_MAX),
      };
    case 'CREATE_APPOINTMENT':
      return {
        ...action,
        jobs: action.jobs.map((j) => ({
          ...j,
          name: reinject(j.name, map, TEXT_MAX) ?? j.name,
        })),
        mechanicHint: reinject(action.mechanicHint, map, MECHANIC_HINT_MAX),
        note: reinject(action.note, map, NOTE_MAX),
      };
    case 'ADD_APPOINTMENT_JOBS':
      return {
        ...action,
        jobs: action.jobs.map((j) => ({
          ...j,
          name: reinject(j.name, map, TEXT_MAX) ?? j.name,
        })),
      };
    case 'RESCHEDULE_APPOINTMENT':
      return {
        ...action,
        mechanicHint: reinject(action.mechanicHint, map, MECHANIC_HINT_MAX),
      };
    case 'ASSIGN_APPOINTMENT_MECHANIC':
      return {
        ...action,
        mechanicHint:
          reinject(action.mechanicHint, map, MECHANIC_HINT_MAX) ??
          action.mechanicHint,
      };
    case 'CREATE_WORK_ORDER':
      return {
        ...action,
        jobs: action.jobs.map((j) => ({
          ...j,
          name: reinject(j.name, map, TEXT_MAX) ?? j.name,
        })),
        note: reinject(action.note, map, NOTE_MAX),
      };
    default:
      return action;
  }
}

/**
 * Valida la salida del LLM contra el esquema v1: solo se acepta lo del esquema, lo demás
 * se descarta. Los tipos desconocidos van a `notUnderstood`, hay como mucho 10 acciones y
 * `plate` solo vale si es un marcador emitido por el backend. JSON roto → `BAD_RESPONSE`.
 * Los textos con marcadores se reinyectan después de validar.
 */
export function parseAssistantActions(
  raw: string,
  personalMap: PersonalDataMap,
): ParsedAssistantOutput {
  const json = extractJson(raw);
  if (!isObject(json) || !Array.isArray(json.actions))
    throw new AiProviderError(
      'La IA devolvió un formato inesperado',
      'BAD_RESPONSE',
    );
  if (json.schemaVersion !== undefined && json.schemaVersion !== 1)
    throw new AiProviderError(
      'La IA usó una versión de esquema desconocida',
      'BAD_RESPONSE',
    );

  const notUnderstood: string[] = [];
  const addNotUnderstood = (text: string | null) => {
    if (text && notUnderstood.length < MAX_NOT_UNDERSTOOD)
      notUnderstood.push(reinject(text, personalMap, TEXT_MAX) ?? text);
  };

  const actions: ParsedAssistantAction[] = [];
  let ignored = 0;
  for (const entry of json.actions) {
    const parsed = parseAction(entry, personalMap);
    if (!parsed) {
      addNotUnderstood(describeRejected(entry));
      continue;
    }
    if (actions.length >= MAX_ACTIONS) {
      ignored++;
      continue;
    }
    actions.push(reinjectAction(parsed, personalMap));
  }
  if (ignored > 0)
    addNotUnderstood(
      `Se ignoraron ${ignored} acciones: máximo ${MAX_ACTIONS} por borrador`,
    );

  if (Array.isArray(json.notUnderstood))
    for (const item of json.notUnderstood)
      addNotUnderstood(cleanText(item, TEXT_MAX));

  const plateCandidate = cleanText(json.plate, TEXT_MAX);
  const plate =
    plateCandidate &&
    PLATE_MARKER.test(plateCandidate) &&
    isPersonalDataMarker(plateCandidate, personalMap)
      ? (personalMap[plateCandidate.trim()] ?? null)
      : null;

  return { plate, actions, notUnderstood };
}
