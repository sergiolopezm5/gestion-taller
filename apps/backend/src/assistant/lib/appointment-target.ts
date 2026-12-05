import {
  addDaysToDateOnly,
  minutesToHhmm,
  utcToZoned,
} from '../../common/time/zoned-time';
import { capitalize, longDayLabel } from './appointment-slots';
import { AssistantActionType } from './assistant.types';
import { formatPlate } from './spoken-plate';
import {
  SpokenDay,
  SpokenWhen,
  parseSpokenWhen,
  resolveSpokenWhen,
} from './spoken-date';

/**
 * Piezas puras para localizar la cita sobre la que actúa una acción (T-0024): tipos de acción,
 * `target` dictado, estados elegibles, mensajes y etiquetas. Sin Prisma.
 */

export const APPOINTMENT_ACTION_TYPES = [
  'RESCHEDULE_APPOINTMENT',
  'SET_APPOINTMENT_STATUS',
  'ADD_APPOINTMENT_JOBS',
  'ASSIGN_APPOINTMENT_MECHANIC',
] as const satisfies readonly AssistantActionType[];

export type AppointmentActionType = (typeof APPOINTMENT_ACTION_TYPES)[number];

export const isAppointmentAction = (
  type: string,
): type is AppointmentActionType =>
  (APPOINTMENT_ACTION_TYPES as readonly string[]).includes(type);

/** Estados a los que el asistente puede llevar una cita. Nunca `COMPLETED` ni `CONFIRMED`. */
export const SETTABLE_STATUSES = ['CANCELLED', 'NO_SHOW', 'SCHEDULED'] as const;
export type SettableStatus = (typeof SETTABLE_STATUSES)[number];

export function asSettableStatus(value: unknown): SettableStatus | null {
  return typeof value === 'string' &&
    (SETTABLE_STATUSES as readonly string[]).includes(value)
    ? (value as SettableStatus)
    : null;
}

/** Cuándo está la cita **ahora** (no cuándo se quiere mover): día y/o hora, ambos opcionales. */
export interface SpokenTarget {
  day: SpokenDay | null;
  /** "HH:MM" tal como se dijo (24 h). */
  time: string | null;
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Valida el `target` del LLM con las mismas reglas de `day` que `when`. `undefined`/`null`/vacío
 * = sin target. Una forma rota (día inservible, hora que no es HH:MM, no objeto) = `invalid`:
 * quien llama descarta la acción entera, porque ignorar el día dictado ampliaría la búsqueda
 * a otras citas.
 */
export function parseSpokenTarget(
  raw: unknown,
): { ok: true; target: SpokenTarget | null } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, target: null };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false };
  const source = raw as Record<string, unknown>;
  const hasDay = source.day !== undefined && source.day !== null;
  const hasTime = source.time !== undefined && source.time !== null;
  if (!hasDay && !hasTime) return { ok: true, target: null };
  if (hasTime && (typeof source.time !== 'string' || !HHMM.test(source.time)))
    return { ok: false };
  const when = parseSpokenWhen({
    mode: hasTime ? 'EXACT' : 'ON_DAY',
    day: hasDay ? source.day : null,
    time: hasTime ? source.time : null,
    partOfDay: 'ANY',
  });
  if (!when) return { ok: false };
  return { ok: true, target: { day: when.day, time: when.time } };
}

/** Lee un `target` ya guardado en `input`; cualquier cosa rara = sin target. */
export function readTarget(value: unknown): SpokenTarget | null {
  const parsed = parseSpokenTarget(value);
  return parsed.ok ? parsed.target : null;
}

/** Rango de días locales [from, to) que cubre el `day` del target, o null si no hay día. */
export function targetDateRange(
  target: SpokenTarget | null,
  now: Date,
  timeZone: string,
): { from: string; to: string } | null {
  if (!target?.day) return null;
  const when: SpokenWhen = {
    mode: 'ON_DAY',
    day: target.day,
    time: null,
    partOfDay: 'ANY',
  };
  const rw = resolveSpokenWhen(when, { now, timeZone });
  if (rw.kind !== 'RANGE') return null;
  return { from: rw.fromDate, to: addDaysToDateOnly(rw.fromDate, rw.days) };
}

/**
 * ¿La cita empieza a la hora dictada? «A las 4» sin más cuenta las 4 y las 16 (aquí solo se
 * filtra entre citas que existen: no hay que adivinar nada).
 */
export function matchesTargetTime(
  time: string | null,
  startAt: Date,
  timeZone: string,
): boolean {
  if (!time) return true;
  const [h, m] = time.split(':').map(Number);
  const local = utcToZoned(startAt, timeZone).minutes;
  const wanted = [h * 60 + m];
  if (h >= 1 && h <= 11) wanted.push((h + 12) * 60 + m);
  return wanted.includes(local);
}

/** Estados sobre los que puede actuar cada acción. */
export function eligibleStatuses(
  type: AppointmentActionType,
  newStatus: SettableStatus | null,
): string[] {
  if (type === 'SET_APPOINTMENT_STATUS' && newStatus === 'SCHEDULED')
    return ['CANCELLED', 'NO_SHOW'];
  return ['SCHEDULED', 'CONFIRMED'];
}

export const RECEIVED_REASON =
  'El vehículo ya se ha recibido: gestiónalo desde la orden de trabajo';

/** Motivo cuando hay citas que encajan pero ninguna sirve para la acción. */
export function ineligibleReason(
  type: AppointmentActionType,
  newStatus: SettableStatus | null,
  statuses: string[],
): string {
  if (statuses.includes('COMPLETED')) return RECEIVED_REASON;
  if (type === 'SET_APPOINTMENT_STATUS') {
    if (newStatus === 'SCHEDULED') return 'La cita ya está activa';
    return 'La cita ya está anulada o marcada como no presentada';
  }
  return 'La cita está anulada: reactívala antes';
}

const STATUS_TAG: Record<string, string> = {
  CANCELLED: 'anulada',
  NO_SHOW: 'no se presentó',
};

/**
 * "Jueves 10 de diciembre, 10:00 · 1234 BCD · Cambio de aceite (anulada)". Una cita de día sin
 * hora (`scheduledDate`) dice "Viernes 11 de diciembre · sin hora · …": nunca "00:00".
 */
export function appointmentLabel(p: {
  startAt: Date;
  /** `AAAA-MM-DD` si la cita es de día sin hora. */
  scheduledDate?: string | null;
  timeZone: string;
  plate: string | null;
  title: string;
  status: string;
}): string {
  const head = p.scheduledDate
    ? `${capitalize(longDayLabel(p.scheduledDate, p.timeZone))} · sin hora`
    : (() => {
        const day = new Intl.DateTimeFormat('es-ES', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          timeZone: p.timeZone,
        })
          .format(p.startAt)
          .replace(',', '');
        const time = minutesToHhmm(utcToZoned(p.startAt, p.timeZone).minutes);
        return `${capitalize(day)}, ${time}`;
      })();
  const tag = STATUS_TAG[p.status];
  const title = p.title.length > 60 ? `${p.title.slice(0, 59)}…` : p.title;
  return [head, p.plate ? formatPlate(p.plate) : null, title]
    .filter(Boolean)
    .join(' · ')
    .concat(tag ? ` (${tag})` : '');
}
