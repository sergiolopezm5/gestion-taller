/**
 * Carga de un día con visitas "de día sin hora" (lógica pura, sin Prisma).
 * Los minutos sin hora no ocupan hueco: solo se suman al total del día.
 */

export type DayOnlyEntry = { date: string; durationMinutes: number };

export function dayOnlyMinutesFor(
  entries: DayOnlyEntry[],
  date: string,
): number {
  return entries
    .filter((entry) => entry.date === date)
    .reduce((sum, entry) => sum + entry.durationMinutes, 0);
}

/** Porcentaje de carga sobre el total (con hora + sin hora). */
export function loadPercentOf(
  totalMinutes: number,
  availableMinutes: number,
): number {
  if (availableMinutes > 0)
    return Math.round((totalMinutes / availableMinutes) * 100);
  return totalMinutes > 0 ? 100 : 0;
}

/** El día no admite más trabajo: lo reservado, lo sin hora y lo nuevo superan lo disponible. */
export function exceedsDay(input: {
  bookedMinutes: number;
  dayOnlyMinutes: number;
  extraMinutes?: number;
  availableMinutes: number;
}): boolean {
  return (
    input.bookedMinutes + input.dayOnlyMinutes + (input.extraMinutes ?? 0) >
    input.availableMinutes
  );
}

/** Sobrecarga del día por las visitas sin hora (la de reloj va aparte, en `overbookedMinutes`). */
export function isOverloadedByDayOnly(input: {
  bookedMinutes: number;
  dayOnlyMinutes: number;
  availableMinutes: number;
}): boolean {
  return input.dayOnlyMinutes > 0 && exceedsDay(input);
}
