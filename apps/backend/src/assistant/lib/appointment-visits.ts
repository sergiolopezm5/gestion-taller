import { pickWindowVisit } from '../../work-slots/appointment-window';
import { dbToDateOnly } from '../../common/time/zoned-time';

/**
 * Visitas (`WorkSlot`) de una cita para las acciones del asistente (T-0024). Sin Prisma.
 * La visita principal es la que usa la agenda para la fecha de la cita (`syncAppointmentWindow`):
 * la primera con fecha (con hora o de día sin hora) que no está cancelada; si ninguna tiene fecha,
 * la primera.
 */
export interface VisitSlot {
  id: string;
  label: string;
  startAt: Date | null;
  endAt: Date | null;
  /** Día de una visita sin hora (`@db.Date`); nunca junto a `startAt`. */
  scheduledDate: Date | null;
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
  /** `AAAA-MM-DD` si la visita es de día sin hora. */
  scheduledDate: string | null;
  durationMinutes: number;
  mechanicId: string | null;
  bayId: string | null;
  requiresBay: boolean;
  status: string;
}

/** Visita de día sin hora (no confundir con el backlog `UNSCHEDULED`, que no tiene día). */
export const isDayOnlyVisit = (slot: {
  startAt: Date | null;
  scheduledDate: Date | null;
}) => !slot.startAt && !!slot.scheduledDate;

/**
 * Visitas no canceladas en el orden de la agenda (`pickWindowVisit`): por día y, en el mismo día,
 * la que tiene hora antes. Las que no tienen fecha (backlog) van al final.
 */
export function activeVisits<T extends VisitSlot>(
  slots: T[],
  timeZone: string,
): T[] {
  const live = slots.filter((s) => s.status !== 'CANCELLED');
  let rest = live.filter((s) => s.startAt || s.scheduledDate);
  const ordered: T[] = [];
  while (rest.length > 0) {
    const next = pickWindowVisit(rest, timeZone);
    if (!next) break;
    ordered.push(next);
    rest = rest.filter((s) => s !== next);
  }
  return [...ordered, ...live.filter((s) => !s.startAt && !s.scheduledDate)];
}

export function mainVisit<T extends VisitSlot>(
  slots: T[],
  timeZone: string,
): T | null {
  return activeVisits(slots, timeZone)[0] ?? null;
}

export function visitView(slot: VisitSlot): VisitView {
  return {
    id: slot.id,
    label: slot.label,
    startAt: slot.startAt ? slot.startAt.toISOString() : null,
    endAt: slot.endAt ? slot.endAt.toISOString() : null,
    scheduledDate: slot.scheduledDate ? dbToDateOnly(slot.scheduledDate) : null,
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
