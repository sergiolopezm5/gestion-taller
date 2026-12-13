import { BadRequestException } from '@nestjs/common';

/**
 * Utilidades de fecha/hora en la zona horaria del taller.
 * Las fechas "solo día" se manejan como 'YYYY-MM-DD' y las horas como minutos
 * desde la medianoche local. Los instantes se guardan siempre en UTC.
 */

export const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$|^24:00$/;

export function assertDateOnly(value: string, field = 'date'): string {
  if (!DATE_ONLY_RE.test(value)) {
    throw new BadRequestException(`${field} debe tener formato AAAA-MM-DD`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException(`${field} no es una fecha válida`);
  }
  return value;
}

export function hhmmToMinutes(value: string): number {
  if (!HHMM_RE.test(value)) {
    throw new BadRequestException(`Hora no válida: ${value} (usa HH:MM)`);
  }
  const [hh, mm] = value.split(':').map(Number);
  return hh * 60 + mm;
}

export function minutesToHhmm(total: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(total)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function addDaysToDateOnly(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function eachDateOnly(
  from: string,
  to: string,
  maxDays = 370,
): string[] {
  const out: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    out.push(cursor);
    if (out.length > maxDays) {
      throw new BadRequestException(
        `El rango no puede superar ${maxDays} días`,
      );
    }
    cursor = addDaysToDateOnly(cursor, 1);
  }
  return out;
}

/** 1 = lunes … 7 = domingo. */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string) {
  let f = formatterCache.get(timeZone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });
    } catch {
      throw new BadRequestException(`Zona horaria no válida: ${timeZone}`);
    }
    formatterCache.set(timeZone, f);
  }
  return f;
}

function zonedParts(instant: Date, timeZone: string) {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** Instante UTC que corresponde a `date` + `minutes` (hora local del taller). */
export function zonedToUtc(
  date: string,
  minutes: number,
  timeZone: string,
): Date {
  const [year, month, day] = date.split('-').map(Number);
  const target = Date.UTC(year, month - 1, day, 0, 0, 0) + minutes * 60_000;
  let guess = target;
  for (let i = 0; i < 3; i += 1) {
    const p = zonedParts(new Date(guess), timeZone);
    const rendered = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
    );
    const diff = target - rendered;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

/** Fecha local (YYYY-MM-DD) y minutos desde medianoche de un instante. */
export function utcToZoned(instant: Date, timeZone: string) {
  const p = zonedParts(instant, timeZone);
  const date = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  return { date, minutes: p.hour * 60 + p.minute };
}

/** [inicio, fin) en UTC del día local. */
export function utcRangeForLocalDate(date: string, timeZone: string) {
  assertDateOnly(date);
  return {
    start: zonedToUtc(date, 0, timeZone),
    end: zonedToUtc(addDaysToDateOnly(date, 1), 0, timeZone),
  };
}

export function todayInZone(timeZone: string, now = new Date()) {
  return utcToZoned(now, timeZone).date;
}

/** 'AAAA-MM-DD' → valor para una columna `@db.Date` (medianoche UTC de ese día). */
export function dateOnlyToDb(date: string): Date {
  return new Date(`${assertDateOnly(date)}T00:00:00.000Z`);
}

/** Valor de una columna `@db.Date` → 'AAAA-MM-DD'. */
export function dbToDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}
