import {
  WorkOrderServiceLaborStatus,
  WorkOrderServiceStatus,
  WorkSlotStatus,
  WorkSlotWaitingReason,
} from '@prisma/client';
import { dbToDateOnly } from '../common/time/zoned-time';

/**
 * Qué visita cubre cada trabajo de una cita u OT (sin dependencias de Nest).
 *
 * Un trabajo (servicio de la OT o trabajo de la cita) puede estar enlazado a
 * una visita. Sin enlace, lo cubre la visita "general" de su cita u orden: la
 * que no tiene ningún trabajo enlazado (las de siempre, las de "Editar visitas"
 * y las de una OT sin servicios).
 */
export type JobState =
  | 'DONE'
  | 'PLANNED'
  | 'IN_PROGRESS'
  /** Su visita era de un día anterior y no se hizo (o quedó a medias). */
  | 'MISSED'
  | 'UNSCHEDULED'
  /** Sin fecha a la espera de piezas o de aprobación. */
  | 'WAITING'
  /** La visita se terminó pero el trabajo no está marcado como hecho. */
  | 'VISIT_DONE'
  | 'UNPLANNED';

/** Lo que se puede arrastrar desde el organizador a la línea de tiempo. */
export const DRAGGABLE_JOB_STATES: JobState[] = [
  'MISSED',
  'UNSCHEDULED',
  'VISIT_DONE',
  'UNPLANNED',
];

const OPEN_VISIT_STATUSES: WorkSlotStatus[] = [
  WorkSlotStatus.PLANNED,
  WorkSlotStatus.IN_PROGRESS,
  WorkSlotStatus.UNSCHEDULED,
];
const PENDING_VISIT_STATUSES: WorkSlotStatus[] = [
  WorkSlotStatus.PLANNED,
  WorkSlotStatus.UNSCHEDULED,
];

export type CoverageVisit = {
  id: string;
  status: WorkSlotStatus;
  startAt: Date | null;
  endAt: Date | null;
  /** Día de una visita sin hora (columna `@db.Date`). Opcional: quien no lo pasa no detecta las pasadas. */
  scheduledDate?: Date | string | null;
  durationMinutes: number;
  waitingReason: WorkSlotWaitingReason | null;
  completedAt: Date | null;
};

export type CoverageJob = {
  /** null: la OT o la cita entera, cuando no tiene trabajos detallados. */
  id: string | null;
  name: string;
  done: boolean;
  workSlotId: string | null;
  /** Tiempo que queda por reservar; null = sin tiempo (hay que preguntarlo). */
  remainingMinutes: number | null;
  createdAt: Date;
};

export type CoveredJob<
  J extends CoverageJob = CoverageJob,
  V extends CoverageVisit = CoverageVisit,
> = J & {
  state: JobState;
  /** Visita que lo cubre (la enlazada o la general). */
  visit: V | null;
  viaGeneral: boolean;
};

export type PlanAction =
  /** Mover la misma visita (sin fecha, o pasada sin empezar) que cubre exactamente esto. */
  | { kind: 'MOVE'; slotId: string; durationMinutes: number }
  /** Crear una visita nueva con estos trabajos (vacío: la OT o cita entera). */
  | {
      kind: 'CREATE';
      jobIds: string[];
      label: string;
      /** null: falta el tiempo de algún trabajo. */
      durationMinutes: number | null;
      knownMinutes: number;
      missingTime: string[];
    };

export function isServiceDone(service: {
  status: WorkOrderServiceStatus;
  labors: Array<{ status: WorkOrderServiceLaborStatus }>;
}) {
  if (service.status === WorkOrderServiceStatus.DONE) return true;
  return (
    service.labors.length > 0 &&
    service.labors.every(
      (labor) =>
        labor.status === WorkOrderServiceLaborStatus.DONE ||
        labor.status === WorkOrderServiceLaborStatus.CANCELLED,
    )
  );
}

/** Tiempo pendiente: lo estimado menos lo trabajado (null si no queda o no hay estimación). */
export function remainingMinutes(
  estimatedMinutes: number,
  workedMinutes: number,
) {
  const remaining = estimatedMinutes - workedMinutes;
  return remaining > 0 ? remaining : null;
}

/**
 * Visita con fecha de un día anterior que no se cerró. Una visita de solo día
 * (sin `endAt`) lo es si su día es anterior a `todayDate` ('AAAA-MM-DD', hoy en la
 * zona del taller); sin `todayDate` no se puede saber y no cuenta como pasada.
 */
/** Día de una visita sin hora como 'AAAA-MM-DD' (acepta el valor de la columna o el de la vista). */
function scheduledDay(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : dbToDateOnly(value);
}

export function isMissedVisit(
  visit: Pick<CoverageVisit, 'status' | 'endAt'> & {
    scheduledDate?: Date | string | null;
  },
  dayStart: Date,
  todayDate?: string,
) {
  if (
    visit.status !== WorkSlotStatus.PLANNED &&
    visit.status !== WorkSlotStatus.IN_PROGRESS
  )
    return false;
  if (visit.endAt) return visit.endAt.getTime() <= dayStart.getTime();
  const day = scheduledDay(visit.scheduledDate);
  return Boolean(day && todayDate && day < todayDate);
}

export function visitState(
  visit: CoverageVisit,
  dayStart: Date,
  todayDate?: string,
): JobState {
  switch (visit.status) {
    case WorkSlotStatus.PLANNED:
      return isMissedVisit(visit, dayStart, todayDate) ? 'MISSED' : 'PLANNED';
    case WorkSlotStatus.IN_PROGRESS:
      return isMissedVisit(visit, dayStart, todayDate)
        ? 'MISSED'
        : 'IN_PROGRESS';
    case WorkSlotStatus.UNSCHEDULED:
      return visit.waitingReason ? 'WAITING' : 'UNSCHEDULED';
    case WorkSlotStatus.DONE:
      return 'VISIT_DONE';
    default:
      return 'UNPLANNED';
  }
}

/** Visitas sin ningún trabajo enlazado (cubren lo que no está enlazado a otra). */
export function generalVisits<V extends CoverageVisit>(
  jobs: Array<Pick<CoverageJob, 'workSlotId'>>,
  visits: V[],
) {
  const linked = new Set(jobs.map((job) => job.workSlotId).filter(Boolean));
  return visits.filter(
    (visit) =>
      visit.status !== WorkSlotStatus.CANCELLED && !linked.has(visit.id),
  );
}

/** La visita general de referencia: la abierta más próxima o, si no hay, la última terminada. */
export function referenceGeneralVisit<V extends CoverageVisit>(
  general: V[],
  dayStart: Date,
  todayDate?: string,
): V | null {
  const rank = (visit: V) => {
    if (isMissedVisit(visit, dayStart, todayDate)) return 3;
    if (visit.status === WorkSlotStatus.IN_PROGRESS) return 0;
    if (visit.startAt || visit.scheduledDate) return 1;
    return 2;
  };
  const when = (visit: V) =>
    visit.startAt?.getTime() ??
    (Date.parse(scheduledDay(visit.scheduledDate) ?? '') || 0);
  const open = general
    .filter((visit) => OPEN_VISIT_STATUSES.includes(visit.status))
    .sort((a, b) => rank(a) - rank(b) || when(a) - when(b));
  if (open.length > 0) return open[0];
  const doneAt = (visit: V) =>
    (visit.completedAt ?? visit.endAt)?.getTime() ?? 0;
  return (
    general
      .filter((visit) => visit.status === WorkSlotStatus.DONE)
      .sort((a, b) => doneAt(b) - doneAt(a))[0] ?? null
  );
}

export function coverJobs<J extends CoverageJob, V extends CoverageVisit>(
  jobs: J[],
  visits: V[],
  dayStart: Date,
  /**
   * Una visita general terminada cubre también lo añadido después. En las citas
   * sí (sus trabajos se rehacían al editarlas, así que su fecha no sirve); en
   * las OT no (un servicio nuevo es trabajo nuevo).
   */
  options: {
    doneVisitCoversLaterJobs?: boolean;
    /** Hoy ('AAAA-MM-DD', zona del taller): permite detectar las visitas de solo día ya pasadas. */
    todayDate?: string;
  } = {},
): Array<CoveredJob<J, V>> {
  const byId = new Map(
    visits
      .filter((v) => v.status !== WorkSlotStatus.CANCELLED)
      .map((v) => [v.id, v]),
  );
  const general = referenceGeneralVisit(
    generalVisits(jobs, visits),
    dayStart,
    options.todayDate,
  );
  return jobs.map((job) => {
    if (job.done) {
      return {
        ...job,
        state: 'DONE' as const,
        visit: job.workSlotId ? (byId.get(job.workSlotId) ?? null) : null,
        viaGeneral: false,
      };
    }
    if (job.workSlotId) {
      const visit = byId.get(job.workSlotId) ?? null;
      return visit
        ? {
            ...job,
            state: visitState(visit, dayStart, options.todayDate),
            visit,
            viaGeneral: false,
          }
        : {
            ...job,
            state: 'UNPLANNED' as const,
            visit: null,
            viaGeneral: false,
          };
    }
    if (general) {
      // Una visita general ya terminada no cubre lo que se añadió después de terminarla.
      const doneAt = general.completedAt ?? general.endAt;
      const covers =
        general.status !== WorkSlotStatus.DONE ||
        !doneAt ||
        options.doneVisitCoversLaterJobs ||
        job.createdAt.getTime() <= doneAt.getTime();
      if (covers)
        return {
          ...job,
          state: visitState(general, dayStart, options.todayDate),
          visit: general,
          viaGeneral: true,
        };
    }
    return {
      ...job,
      state: 'UNPLANNED' as const,
      visit: null,
      viaGeneral: false,
    };
  });
}

/** Nombre de una visita con varios trabajos: "Aceite", "Aceite + Frenos", "3 trabajos: Aceite, Frenos…". */
export function buildJobsLabel(names: string[], fallback = 'Trabajo') {
  const clean = names.map((name) => name.trim()).filter(Boolean);
  const label =
    clean.length === 0
      ? fallback
      : clean.length === 1
        ? clean[0]
        : clean.length === 2
          ? `${clean[0]} + ${clean[1]}`
          : `${clean.length} trabajos: ${clean.slice(0, 2).join(', ')}…`;
  return label.length > 120 ? `${label.slice(0, 119)}…` : label;
}

/**
 * Qué hacer al planificar estos trabajos: mover su visita si es una sola
 * pendiente que cubre exactamente eso, o crear una visita nueva.
 */
export function planAction<J extends CoverageJob, V extends CoverageVisit>(
  selected: Array<CoveredJob<J, V>>,
  all: Array<CoveredJob<J, V>>,
  fallbackLabel: string,
): PlanAction | null {
  const draggable = selected.filter((job) =>
    DRAGGABLE_JOB_STATES.includes(job.state),
  );
  if (draggable.length === 0) return null;

  const visit = draggable[0].visit;
  if (
    visit &&
    PENDING_VISIT_STATUSES.includes(visit.status) &&
    draggable.every(
      (job) =>
        job.visit?.id === visit.id &&
        (job.state === 'UNSCHEDULED' || job.state === 'MISSED'),
    )
  ) {
    const coveredByVisit = all.filter(
      (job) => !job.done && job.visit?.id === visit.id,
    );
    if (coveredByVisit.length === draggable.length) {
      return {
        kind: 'MOVE',
        slotId: visit.id,
        durationMinutes: visit.durationMinutes,
      };
    }
  }

  const missing = draggable.filter((job) => job.remainingMinutes == null);
  const knownMinutes = draggable.reduce(
    (sum, job) => sum + (job.remainingMinutes ?? 0),
    0,
  );
  return {
    kind: 'CREATE',
    jobIds: draggable
      .map((job) => job.id)
      .filter((id): id is string => Boolean(id)),
    label: draggable.some((job) => job.id)
      ? buildJobsLabel(draggable.map((job) => job.name))
      : fallbackLabel,
    durationMinutes: missing.length > 0 ? null : knownMinutes,
    knownMinutes,
    missingTime: missing.map((job) => job.name),
  };
}
