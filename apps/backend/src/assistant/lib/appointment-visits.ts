/**
 * Visitas (`WorkSlot`) de una cita para las acciones del asistente (T-0024). Sin Prisma.
 * La visita principal es la que usa la agenda para la fecha de la cita (`syncAppointmentWindow`):
 * la primera con fecha que no está cancelada, por `startAt`; si ninguna tiene fecha, la primera.
 */
export interface VisitSlot {
  id: string;
  label: string;
  startAt: Date | null;
  endAt: Date | null;
  durationMinutes: number;
  mechanicId: string | null;
  bayId: string | null;
  requiresBay: boolean;
  status: string;
}

/** Lo que de una visita sale en `resolved.visit`. */
export interface VisitView {
  id: string;
  label: string;
  startAt: string | null;
  endAt: string | null;
  durationMinutes: number;
  mechanicId: string | null;
  bayId: string | null;
  requiresBay: boolean;
  status: string;
}

/** Visitas no canceladas: las que tienen fecha primero (por `startAt`) y después las demás. */
export function activeVisits<T extends VisitSlot>(slots: T[]): T[] {
  const live = slots.filter((s) => s.status !== 'CANCELLED');
  const dated = live
    .filter((s) => s.startAt)
    .sort((a, b) => a.startAt!.getTime() - b.startAt!.getTime());
  return [...dated, ...live.filter((s) => !s.startAt)];
}

export function mainVisit<T extends VisitSlot>(slots: T[]): T | null {
  return activeVisits(slots)[0] ?? null;
}

export function visitView(slot: VisitSlot): VisitView {
  return {
    id: slot.id,
    label: slot.label,
    startAt: slot.startAt ? slot.startAt.toISOString() : null,
    endAt: slot.endAt ? slot.endAt.toISOString() : null,
    durationMinutes: slot.durationMinutes,
    mechanicId: slot.mechanicId,
    bayId: slot.bayId,
    requiresBay: slot.requiresBay,
    status: slot.status,
  };
}

/** Una visita empezada o terminada ya no se mueve ni se reasigna por voz. */
export const isStarted = (slot: { status: string }) =>
  slot.status === 'IN_PROGRESS' || slot.status === 'DONE';

export const VISIT_STARTED_REASON =
  'La visita ya ha empezado: gestiónala desde la agenda';
