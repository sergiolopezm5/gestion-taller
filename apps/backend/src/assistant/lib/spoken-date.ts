import {
  addDaysToDateOnly,
  isoWeekday,
  todayInZone,
  utcToZoned,
  zonedToUtc,
} from '../../common/time/zoned-time';

/**
 * Fechas habladas (T-0023, D-141). El LLM nunca calcula fechas ni recibe "hoy": solo describe
 * lo que oyó (`when`) y este módulo lo convierte con el reloj y la zona horaria del taller.
 * Funciones puras y deterministas: `now` y `timeZone` entran como argumentos.
 */

export type SpokenMode = 'EXACT' | 'FIRST_FREE' | 'ON_DAY';
export type SpokenDayKind =
  | 'TODAY'
  | 'TOMORROW'
  | 'DAY_AFTER'
  | 'WEEKDAY'
  | 'DATE'
  | 'NEXT_WEEK';
export type PartOfDay = 'AM' | 'PM' | 'ANY';

export interface SpokenDay {
  kind: SpokenDayKind;
  /** 1 = lunes … 7 = domingo. Solo con `WEEKDAY`. */
  weekday?: number;
  /** "DD-MM", sin año. Solo con `DATE`. */
  date?: string;
}

export interface SpokenWhen {
  mode: SpokenMode;
  day: SpokenDay | null;
  /** "HH:MM" tal como se dijo (24 h). */
  time: string | null;
  partOfDay: PartOfDay;
}

const MODES: readonly SpokenMode[] = ['EXACT', 'FIRST_FREE', 'ON_DAY'];
const DAY_KINDS: readonly SpokenDayKind[] = [
  'TODAY',
  'TOMORROW',
  'DAY_AFTER',
  'WEEKDAY',
  'DATE',
  'NEXT_WEEK',
];
const PARTS: readonly PartOfDay[] = ['AM', 'PM', 'ANY'];

const DATE_RE = /^(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; // febrero con 29: se permite 29-02

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function validDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = DATE_RE.exec(value);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1])
    return null;
  return value;
}

function validTime(value: unknown): string | null {
  return typeof value === 'string' && TIME_RE.test(value) ? value : null;
}

/**
 * Valida el `when` del LLM. Devuelve `null` si queda incoherente; no adivina.
 * - Campos desconocidos: descartados. `time` o `partOfDay` mal formados (ISO, "25:00"…): ese campo se ignora.
 * - `day` presente pero inservible (tipo desconocido, ISO, `WEEKDAY` sin `weekday` válido, `DATE` sin
 *   `date` válida): `null` en todo el `when`. Ignorarlo convertiría "el 4 de diciembre" mal formado en "hoy".
 * - `EXACT` exige `time`; `ON_DAY` exige `day`. Sin `day` en `EXACT` = hoy.
 */
export function parseSpokenWhen(raw: unknown): SpokenWhen | null {
  if (!isRecord(raw)) return null;
  const mode = MODES.find((m) => m === raw.mode);
  if (!mode) return null;

  let day: SpokenDay | null = null;
  if (raw.day !== undefined && raw.day !== null) {
    if (!isRecord(raw.day)) return null;
    const source = raw.day;
    const kind = DAY_KINDS.find((k) => k === source.kind);
    if (!kind) return null;
    if (kind === 'WEEKDAY') {
      const weekday = source.weekday;
      if (
        typeof weekday !== 'number' ||
        !Number.isInteger(weekday) ||
        weekday < 1 ||
        weekday > 7
      )
        return null;
      day = { kind, weekday };
    } else if (kind === 'DATE') {
      const date = validDate(source.date);
      if (!date) return null;
      day = { kind, date };
    } else {
      day = { kind };
    }
  }

  const time = validTime(raw.time);
  const partOfDay = PARTS.find((p) => p === raw.partOfDay) ?? 'ANY';

  if (mode === 'EXACT' && !time) return null;
  if (mode === 'ON_DAY' && !day) return null;
  return { mode, day, time, partOfDay };
}

export interface HoursInterval {
  start: string;
  end: string;
}

export interface ResolveOptions {
  now: Date;
  timeZone: string;
  /** Horario del taller de un día local ("YYYY-MM-DD"); `null` o vacío = cerrado o desconocido. */
  hours?: (date: string) => HoursInterval[] | null;
}

export type DoubtReason = 'PAST' | 'AMBIGUOUS_HOUR' | 'AMBIGUOUS_DAY';

export type ResolvedWhen =
  | {
      kind: 'EXACT';
      /** Día local "YYYY-MM-DD". */
      date: string;
      /** Hora local "HH:MM" ya con mañana/tarde resuelto. */
      time: string;
      startAt: Date;
      /** La hora no existía (salto de marzo) y se ha adelantado a la siguiente que sí existe. */
      adjustedForClockChange: boolean;
    }
  | {
      kind: 'RANGE';
      fromDate: string;
      days: number;
      preference: PartOfDay;
      /** Cómo nombrar el día en un aviso: "el jueves", "mañana", "la semana que viene". */
      fromDayLabel: string | null;
    }
  | {
      kind: 'DOUBT';
      reason: DoubtReason;
      message: string;
      candidates?: Date[];
    };

export const FIRST_FREE_DAYS = 21;

const WEEKDAY_NAMES = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
];
const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const pad = (n: number) => String(n).padStart(2, '0');
const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const fromMinutes = (total: number) =>
  `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;

const isLeap = (year: number) =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/**
 * "DD-MM" sin año = la próxima vez que llega: hoy si es hoy; si ya pasó este año, el siguiente.
 * 29-02 → el próximo año bisiesto (puede ser dentro de hasta 8 años; el consumidor puede avisar
 * porque la fecha queda lejos). Nunca devuelve una fecha inexistente.
 */
function nextDate(today: string, ddmm: string): string {
  const [dd, mm] = ddmm.split('-').map(Number);
  const startYear = Number(today.slice(0, 4));
  for (let year = startYear; year <= startYear + 8; year += 1) {
    if (dd === 29 && mm === 2 && !isLeap(year)) continue;
    const candidate = `${year}-${pad(mm)}-${pad(dd)}`;
    if (candidate >= today) return candidate;
  }
  /* istanbul ignore next: inalcanzable con un `DD-MM` validado */
  return today;
}

function dayLabel(day: SpokenDay | null, date: string): string | null {
  if (!day) return null;
  switch (day.kind) {
    case 'TODAY':
      return 'hoy';
    case 'TOMORROW':
      return 'mañana';
    case 'DAY_AFTER':
      return 'pasado mañana';
    case 'WEEKDAY':
      return `el ${WEEKDAY_NAMES[(day.weekday ?? 1) - 1]}`;
    case 'DATE': {
      const [, m, d] = date.split('-').map(Number);
      return `el ${d} de ${MONTH_NAMES[m - 1]}`;
    }
    case 'NEXT_WEEK':
      return 'la semana que viene';
  }
}

/** Día local al que apunta `day` (para `NEXT_WEEK`, su lunes). Sin `day` = hoy. */
function dayToDate(day: SpokenDay | null, today: string): string {
  if (!day) return today;
  switch (day.kind) {
    case 'TODAY':
      return today;
    case 'TOMORROW':
      return addDaysToDateOnly(today, 1);
    case 'DAY_AFTER':
      return addDaysToDateOnly(today, 2);
    case 'WEEKDAY': {
      // Siguiente vez que llega, sin contar hoy: un jueves, "el jueves" es el de la semana siguiente.
      const diff = ((day.weekday ?? 1) - isoWeekday(today) + 7) % 7 || 7;
      return addDaysToDateOnly(today, diff);
    }
    case 'DATE':
      return nextDate(today, day.date ?? '01-01');
    case 'NEXT_WEEK':
      return addDaysToDateOnly(today, 8 - isoWeekday(today)); // lunes siguiente
  }
}

/**
 * Instante UTC de una hora local. Si esa hora no existe (02:30 del último domingo de marzo en
 * Europe/Madrid) se adelanta una hora (03:30) en lugar de fallar; `adjusted` lo indica. Si la hora
 * existe dos veces (octubre) se queda con la que devuelve `zonedToUtc` (determinista).
 */
function toInstant(date: string, minutes: number, timeZone: string) {
  const instant = zonedToUtc(date, minutes, timeZone);
  const back = utcToZoned(instant, timeZone);
  if (back.date === date && back.minutes === minutes)
    return { instant, adjusted: false };
  return {
    instant: zonedToUtc(date, minutes + 60, timeZone),
    adjusted: true,
  };
}

const inside = (intervals: HoursInterval[], minutes: number) =>
  intervals.some(
    (i) => toMinutes(i.start) <= minutes && minutes < toMinutes(i.end),
  );

/**
 * Convierte el `when` validado en una fecha concreta, un rango de búsqueda o una duda.
 *
 * Reglas de la hora ("a las 4"):
 * - `PM` con hora 1-11 suma 12; `AM`, y las horas 0 y 12-23, se toman tal cual.
 * - `ANY` con hora 1-11 es ambigua. Con el horario del día (`hours`): si solo una de las dos cabe, esa;
 *   si caben las dos, duda `AMBIGUOUS_HOUR` con ambas (las que no estén en el pasado). Si ninguna cabe
 *   o no hay horario: 1-7 es la tarde (nadie cita a las 4 de la madrugada) y 8-11 la mañana.
 * - Una hora en el pasado (hoy) es duda `PAST`; no se salta al día siguiente por iniciativa propia.
 */
export function resolveSpokenWhen(
  when: SpokenWhen,
  options: ResolveOptions,
): ResolvedWhen {
  const { now, timeZone, hours } = options;
  const today = todayInZone(timeZone, now);
  const date = dayToDate(when.day, today);
  const label = dayLabel(when.day, date);

  if (when.mode === 'FIRST_FREE') {
    return {
      kind: 'RANGE',
      fromDate: date, // sin día = hoy; con día ("primer hueco desde el lunes") empieza ahí
      days: FIRST_FREE_DAYS,
      preference: when.partOfDay,
      fromDayLabel: when.day ? label : null,
    };
  }

  if (when.mode === 'ON_DAY') {
    const week = when.day?.kind === 'NEXT_WEEK';
    return {
      kind: 'RANGE',
      fromDate: date,
      days: week ? 7 : 1,
      preference: when.partOfDay,
      fromDayLabel: label,
    };
  }

  // EXACT
  if (when.day?.kind === 'NEXT_WEEK' || !when.time) {
    return {
      kind: 'DOUBT',
      reason: 'AMBIGUOUS_DAY',
      message: 'No he entendido qué día exacto quieres. ¿Qué día y a qué hora?',
    };
  }
  const [h, m] = when.time.split(':').map(Number);
  const make = (hour: number) => toInstant(date, hour * 60 + m, timeZone);
  const exact = (hour: number): ResolvedWhen => {
    const { instant, adjusted } = make(hour);
    if (instant.getTime() <= now.getTime()) {
      return {
        kind: 'DOUBT',
        reason: 'PAST',
        message: `La hora ${fromMinutes(hour * 60 + m)} de ${label ?? 'hoy'} ya ha pasado. ¿Qué hora quieres?`,
      };
    }
    return {
      kind: 'EXACT',
      date,
      time: fromMinutes(hour * 60 + m),
      startAt: instant,
      adjustedForClockChange: adjusted,
    };
  };

  if (when.partOfDay === 'PM' && h >= 1 && h <= 11) return exact(h + 12);
  if (when.partOfDay !== 'ANY' || h < 1 || h > 11) return exact(h);

  // "A las 4" sin más: mañana o tarde.
  const intervals = hours?.(date) ?? null;
  const fits = (hour: number) =>
    !!intervals && inside(intervals, hour * 60 + m);
  const amFits = fits(h);
  const pmFits = fits(h + 12);
  if (amFits && pmFits) {
    const amFuture = make(h).instant.getTime() > now.getTime();
    const pmFuture = make(h + 12).instant.getTime() > now.getTime();
    if (!amFuture && !pmFuture) return exact(h + 12); // ambas pasadas → PAST
    if (!amFuture) return exact(h + 12);
    if (!pmFuture) return exact(h);
    const candidates = [make(h).instant, make(h + 12).instant];
    return {
      kind: 'DOUBT',
      reason: 'AMBIGUOUS_HOUR',
      message: `¿A las ${h}:${pad(m)} de la mañana o de la tarde?`,
      candidates,
    };
  }
  if (amFits) return exact(h);
  if (pmFits) return exact(h + 12);
  return exact(h <= 7 ? h + 12 : h);
}
