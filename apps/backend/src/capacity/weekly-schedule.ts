import { BadRequestException } from '@nestjs/common';
import { hhmmToMinutes } from '../common/time/zoned-time';

export type ScheduleSpan = { start: string; end: string };
/** Claves '1'..'7' (lunes..domingo). Día sin tramos = cerrado. */
export type WeeklySchedule = Record<string, ScheduleSpan[]>;

export const WEEKDAY_KEYS = ['1', '2', '3', '4', '5', '6', '7'] as const;

export function defaultWeeklySchedule(
  start = '08:00',
  end = '18:00',
): WeeklySchedule {
  const workday = [{ start, end }];
  return {
    '1': workday,
    '2': workday,
    '3': workday,
    '4': workday,
    '5': workday,
    '6': [],
    '7': [],
  };
}

/** Lee un horario guardado en JSON; si no es válido devuelve el de reserva. */
export function parseWeeklySchedule(
  value: unknown,
  fallback: WeeklySchedule,
): WeeklySchedule {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return fallback;
  const source = value as Record<string, unknown>;
  const out: WeeklySchedule = {};
  for (const key of WEEKDAY_KEYS) {
    const spans = Array.isArray(source[key]) ? (source[key] as unknown[]) : [];
    out[key] = spans
      .filter(
        (span): span is ScheduleSpan =>
          !!span &&
          typeof (span as ScheduleSpan).start === 'string' &&
          typeof (span as ScheduleSpan).end === 'string',
      )
      .map((span) => ({ start: span.start, end: span.end }));
  }
  return out;
}

/** Valida y normaliza un horario recibido de la API (lanza 400 si no es coherente). */
export function validateWeeklySchedule(value: unknown): WeeklySchedule {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException(
      'El horario debe ser un objeto por día de la semana',
    );
  }
  const parsed = parseWeeklySchedule(value, defaultWeeklySchedule());
  for (const key of WEEKDAY_KEYS) {
    const spans = parsed[key]
      .map((span) => ({
        ...span,
        s: hhmmToMinutes(span.start),
        e: hhmmToMinutes(span.end),
      }))
      .sort((a, b) => a.s - b.s);
    for (let i = 0; i < spans.length; i += 1) {
      if (spans[i].e <= spans[i].s) {
        throw new BadRequestException(
          `Tramo no válido (${spans[i].start}-${spans[i].end}): la hora de fin debe ser posterior a la de inicio`,
        );
      }
      if (i > 0 && spans[i].s < spans[i - 1].e) {
        throw new BadRequestException(
          'Los tramos de un mismo día no pueden solaparse',
        );
      }
    }
    parsed[key] = spans.map(({ start, end }) => ({ start, end }));
    if (parsed[key].length > 4) {
      throw new BadRequestException('Como máximo 4 tramos por día');
    }
  }
  return parsed;
}

export function spansToMinutes(spans: ScheduleSpan[]) {
  return spans.map((span) => ({
    start: hhmmToMinutes(span.start),
    end: hhmmToMinutes(span.end),
  }));
}
