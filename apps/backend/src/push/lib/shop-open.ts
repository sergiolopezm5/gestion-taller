import { isoWeekday, utcToZoned } from '../../common/time/zoned-time';
import { WeeklySchedule, spansToMinutes } from '../../capacity/weekly-schedule';

/**
 * ¿Está el taller abierto en este instante según su horario semanal y su zona horaria?
 * Mismo criterio que la capacidad: tramos [inicio, fin) del día local; día sin tramos = cerrado.
 * Los cierres puntuales (festivos) los comprueba quien llama.
 */
export function isShopOpenAt(
  schedule: WeeklySchedule,
  timeZone: string,
  at: Date,
): boolean {
  const { date, minutes } = utcToZoned(at, timeZone);
  const spans = spansToMinutes(schedule[String(isoWeekday(date))] ?? []);
  return spans.some((span) => minutes >= span.start && minutes < span.end);
}
