import {
  DATE_ONLY_RE,
  minutesToHhmm,
  utcToZoned,
  zonedToUtc,
} from '../../common/time/zoned-time';
import { stripAccents } from '../../estimations/lib/job-text';

/**
 * Piezas puras de los huecos de `CREATE_APPOINTMENT` (T-0023): id sintético, qué conflictos de
 * la capacidad bloquean, nombre de mecánico y etiquetas. Sin Prisma.
 */

/** Conflictos de `checkPlacements` que impiden la cita (D-141 y decisión del 2-dic-2026). */
export const BLOCKING_CODES: ReadonlySet<string> = new Set([
  'SHOP_CLOSED',
  'OUTSIDE_HOURS',
  'SPANS_DAYS',
]);

export interface ConflictLike {
  code: string;
  message: string;
  info?: boolean;
}

/** Separa los conflictos en bloqueos, avisos (se puede confirmar) e informativos (se ignoran). */
export function splitConflicts(conflicts: ConflictLike[]) {
  const blocking = conflicts.filter((c) => BLOCKING_CODES.has(c.code));
  const warnings = conflicts.filter(
    (c) => !BLOCKING_CODES.has(c.code) && !c.info,
  );
  return { blocking, warnings };
}

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const UUID =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Id sintético de un hueco: `startAtISO|mechanicId|bayId` (los ids vacíos = sin mecánico/elevador). */
export function buildSlotId(
  startAt: Date,
  mechanicId: string | null,
  bayId: string | null,
): string {
  return `${startAt.toISOString()}|${mechanicId ?? ''}|${bayId ?? ''}`;
}

/** Id sintético de un hueco de día sin hora (D-215): `AAAA-MM-DD|mechanicId|` (sin elevador). */
export function buildDaySlotId(
  date: string,
  mechanicId: string | null,
): string {
  return `${date}|${mechanicId ?? ''}|`;
}

export interface ParsedTimedSlotId {
  kind: 'TIMED';
  startAt: Date;
  mechanicId: string | null;
  bayId: string | null;
}

export interface ParsedDaySlotId {
  kind: 'DAY';
  /** Día local `AAAA-MM-DD`. */
  scheduledDate: string;
  mechanicId: string | null;
}

export type ParsedSlotId = ParsedTimedSlotId | ParsedDaySlotId;

/** `AAAA-MM-DD` que existe en el calendario. */
export function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_ONLY_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

/**
 * Lee un id de hueco con rigor: ISO UTC válido (con hora) o `AAAA-MM-DD` válido (día sin hora, con
 * el elevador siempre vacío) y ids con forma de UUID. No dice nada sobre el tenant: quien lo usa
 * debe comprobar que el mecánico y el elevador existen en el taller.
 */
export function parseSlotId(id: unknown): ParsedSlotId | null {
  if (typeof id !== 'string' || id.length > 120) return null;
  const parts = id.split('|');
  if (parts.length !== 3) return null;
  const [head, mechanicId, bayId] = parts;
  if (mechanicId && !UUID.test(mechanicId)) return null;
  if (bayId && !UUID.test(bayId)) return null;
  if (DATE_ONLY_RE.test(head)) {
    if (!isValidDateOnly(head) || bayId) return null;
    return {
      kind: 'DAY',
      scheduledDate: head,
      mechanicId: mechanicId || null,
    };
  }
  if (!ISO_UTC.test(head)) return null;
  const startAt = new Date(head);
  if (Number.isNaN(startAt.getTime())) return null;
  return {
    kind: 'TIMED',
    startAt,
    mechanicId: mechanicId || null,
    bayId: bayId || null,
  };
}

const norm = (value: string) =>
  stripAccents(value.toLowerCase())
    .replace(/[^a-z0-9@\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Mecánicos que encajan con "Juan" / "juan perez": cada palabra dicha es el inicio de alguna
 * palabra del nombre (sin tildes ni mayúsculas). Sin pista o sin palabras útiles: ninguno.
 */
export function matchMechanics<T extends { name: string }>(
  hint: string | null | undefined,
  mechanics: T[],
): T[] {
  const words = norm(hint ?? '')
    .split(' ')
    .filter((w) => w.length >= 2);
  if (words.length === 0) return [];
  return mechanics.filter((m) => {
    const nameWords = norm(m.name.split('@')[0]).split(' ');
    return words.every((w) => nameWords.some((n) => n.startsWith(w)));
  });
}

export const capitalize = (value: string) =>
  value ? value[0].toUpperCase() + value.slice(1) : value;

/** Día de un instante en la zona del taller: "jueves 10 de diciembre". */
export function slotDayLabel(startAt: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  })
    .format(startAt)
    .replace(',', '');
}

/** Tramo horario de un hueco en la zona del taller: "10:00–10:30". */
export function slotTimeLabel(
  startAt: Date,
  endAt: Date,
  timeZone: string,
): string {
  const from = minutesToHhmm(utcToZoned(startAt, timeZone).minutes);
  const to = minutesToHhmm(utcToZoned(endAt, timeZone).minutes);
  return `${from}–${to}`;
}

/** "jueves 10 de diciembre, 10:00–10:30 · Juan · Elevador 1". */
export function slotLabel(
  startAt: Date,
  endAt: Date,
  timeZone: string,
  mechanicName: string | null,
  bayName: string | null,
): string {
  return [
    `${slotDayLabel(startAt, timeZone)}, ${slotTimeLabel(startAt, endAt, timeZone)}`,
    mechanicName,
    bayName,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Día largo en la zona del taller: "viernes 11 de diciembre" (el día `AAAA-MM-DD`, no un instante). */
export function longDayLabel(date: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  })
    .format(zonedToUtc(date, 12 * 60, timeZone))
    .replace(',', '');
}

/** "viernes 11 de diciembre · sin hora · Juan". */
export function dayOnlyLabel(
  date: string,
  timeZone: string,
  mechanicName: string | null,
): string {
  return [longDayLabel(date, timeZone), 'sin hora', mechanicName]
    .filter(Boolean)
    .join(' · ');
}
