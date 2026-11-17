import type { AppointmentStatus, WorkSlot } from '@/features/planning/model/types'
import type { WorkOrderPriority, WorkOrderStatus } from '@/features/workOrders/model/types'

/** Estado de un trabajo (servicio de la OT, trabajo de la cita o la OT entera). */
export type OrganizerJobState =
  | 'DONE'
  | 'PLANNED'
  | 'IN_PROGRESS'
  /** Su visita era de un día anterior y no se hizo (en una cita: el coche no vino). */
  | 'MISSED'
  | 'UNSCHEDULED'
  /** Sin fecha a la espera de piezas o aprobación. */
  | 'WAITING'
  /** La visita se terminó pero el trabajo no está marcado como hecho. */
  | 'VISIT_DONE'
  | 'UNPLANNED'

export const DRAGGABLE_JOB_STATES: OrganizerJobState[] = ['MISSED', 'UNSCHEDULED', 'VISIT_DONE', 'UNPLANNED']

export type PlanAction =
  /** Mover la misma visita (sin fecha, o pasada sin empezar). */
  | { kind: 'MOVE'; slotId: string; durationMinutes: number }
  /** Crear una visita con estos trabajos (vacío: la OT o cita entera). */
  | {
      kind: 'CREATE'
      jobIds: string[]
      label: string
      /** null: falta el tiempo de algún trabajo (hay que preguntarlo). */
      durationMinutes: number | null
      knownMinutes: number
      missingTime: string[]
    }

export type OrganizerOwner = { kind: 'WORK_ORDER' | 'APPOINTMENT'; id: string }

export type OrganizerJob = {
  /**
   * JOB: un trabajo (o la OT/cita entera). VISIT: una visita que no cubre
   * ningún trabajo (p. ej. una segunda visita sin fecha); se planifica moviéndola.
   */
  kind: 'JOB' | 'VISIT'
  /** Id del trabajo; 'whole' = la OT o cita entera; 'visit:<id>' = visita. */
  key: string
  id: string | null
  name: string
  state: OrganizerJobState
  remainingMinutes: number | null
  visit: WorkSlot | null
  viaGeneral: boolean
  action: PlanAction | null
}

export type OrganizerCard = {
  key: string
  owner: OrganizerOwner
  title: string | null
  internalNumber: string | null
  status: WorkOrderStatus | null
  appointmentStatus: AppointmentStatus | null
  priority: WorkOrderPriority | null
  promisedAt: string | null
  plate: string | null
  vehicleLabel: string | null
  customerName: string | null
  isOnSite: boolean
  blockedStatus: WorkOrderStatus | null
  /** Cita cuyo coche no vino: cuándo debía venir. */
  missedAt: string | null
  hasDetailedJobs: boolean
  jobs: OrganizerJob[]
  whole: PlanAction | null
  allPlanned: boolean
  urgencyScore: number
}

export type Organizer = {
  generatedAt: string
  onSite: OrganizerCard[]
  undated: OrganizerCard[]
}

/** Lo que se arrastra desde el organizador a la línea de tiempo (dnd-kit). */
export type OrganizerDragItem = {
  card: OrganizerCard
  /** null: la OT o cita entera. */
  job: OrganizerJob | null
  action: PlanAction
}

/** Minutos de lo arrastrado (null: aún no se sabe). */
export function dragMinutes(item: OrganizerDragItem) {
  return item.action.durationMinutes
}
