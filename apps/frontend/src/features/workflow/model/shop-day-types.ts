import type { AgendaMode, AppointmentStatus, WorkSlot, WorkTiming } from '@/features/planning/model/types'
import type { WorkOrderPriority, WorkOrderStatus } from '@/features/workOrders/model/types'

export type ShopDayLane = {
  id: string
  kind: 'MECHANIC' | 'BAY'
  name: string
  color: string | null
  working: Array<{ start: string; end: string }>
  availableMinutes: number
  bookedMinutes: number
}

export type ShopDaySlot = WorkSlot & {
  laneId: string | null
  /** Tramos si la visita continúa tras un descanso. */
  segments?: Array<{ start: string; end: string }> | null
}

export type ShopDayAbsence = {
  id: string
  title: string
  startAt: string
  endAt: string
  allDay: boolean
  eventType: string
  userId: string | null
  bayId: string | null
  laneId: string | null
  isClosure: boolean
}

export type ShopDayArrival = {
  appointmentId: string
  status: AppointmentStatus
  title: string
  jobs: Array<{ id: string; name: string; durationMinutes: number }>
  notes: string | null
  startAt: string | null
  /** Día de una llegada sin hora ('AAAA-MM-DD'); solo en `arrivalsWithoutTime`. */
  scheduledDate?: string | null
  timing?: WorkTiming
  /** Suma de la duración de sus visitas (solo en `arrivalsWithoutTime`). */
  durationMinutes?: number
  mechanicName?: string | null
  plate: string | null
  vehicleLabel: string | null
  customerName: string | null
  customerPhone: string | null
  workOrderId: string | null
  /** Urgencia de la OT de la que es continuación (las citas no tienen prioridad propia). */
  priority?: WorkOrderPriority | null
  isLate: boolean
  slotIds: string[]
}

export type ShopDayVehicle = {
  workOrderId: string
  internalNumber: string
  /** Título de la OT (si lo tiene). */
  title: string | null
  status: WorkOrderStatus
  priority: WorkOrderPriority
  promisedAt: string | null
  isOverdue: boolean
  plate: string | null
  vehicleLabel: string | null
  vehicleColor: string | null
  customerName: string | null
  customerPhone: string | null
  isOnSite: boolean
  checkedInAt: string | null
  statusChangedAt: string
  blockedReason: string | null
  notes: string | null
  jobs: Array<{
    id: string
    name: string
    done: boolean
    inProgress: boolean
    /** Estado de planificación (PLANNED, UNPLANNED, VISIT_DONE…). */
    state?: string | null
    /** Quién lo hace: el mecánico de su visita o de sus manos de obra. */
    mechanicName?: string | null
    /** Cuándo está planificado. */
    plannedAt?: string | null
  }>
  pendingJobs: number
  totalJobs: number
  estimatedMinutes: number
  workedMinutes: number
  runningTimer: { since: string; userId: string; userName: string | null } | null
  mechanics: string[]
  bays: string[]
  nextSlot: {
    id: string
    label: string
    startAt: string | null
    endAt: string | null
    scheduledDate?: string | null
    timing?: WorkTiming
    status: string
    mechanicName: string | null
  } | null
  /** Primera visita abierta con fecha, de cualquier día (en curso primero). */
  plannedSlot: { id: string; label: string; startAt: string; status: string; mechanicName: string | null } | null
  /** Visitas abiertas que aún no tienen fecha. */
  unscheduledSlots: number
  /** Trabajos (servicios) que faltan por organizar. */
  unplannedJobs: number
  shelf: { code: string; kitStatus: 'PENDING' | 'PARTIAL' | 'READY'; needsReview: boolean } | null
  pendingPurchaseLines: number
  urgentInspectionItems: number
  inspections?: Array<{ id: string; name: string; status: 'IN_PROGRESS' | 'COMPLETED'; urgent: number; attention: number }>
  urgencyScore: number
}

export type ShopDay = {
  date: string
  isToday: boolean
  /** Día de trabajo: hoy o, si hoy está cerrado, el próximo día abierto. */
  workDate: string
  /** Es el día de trabajo: aquí salen los coches que siguen en el taller. */
  isWorkDay: boolean
  timeZone: string
  generatedAt: string
  mode: AgendaMode
  effectiveMode: AgendaMode
  slotMinutes: number
  rowsKind: 'MECHANIC' | 'BAY' | 'NONE'
  window: { start: string; end: string }
  isClosed: boolean
  /** Horario del taller ese día. */
  shopHours: Array<{ start: string; end: string }>
  kpis: {
    arrivalsPending: number
    onSite: number
    inProgress: number
    blocked: number
    readyToDeliver: number
    overdue: number
    availableMinutes: number
    bookedMinutes: number
    /** Minutos de citas sin hora (ya incluidos en `bookedMinutes`). */
    dayOnlyMinutes?: number
    loadPercent: number
  }
  lanes: ShopDayLane[]
  slots: ShopDaySlot[]
  absences: ShopDayAbsence[]
  arrivals: ShopDayArrival[]
  /** Llegadas del día sin hora, aparte de `arrivals`. */
  arrivalsWithoutTime?: ShopDayArrival[]
  vehicles: ShopDayVehicle[]
}

export type AutoPlanResult = {
  applied: boolean
  moves: Array<{
    slotId: string
    label: string
    plate: string | null
    from: { startAt: string | null; mechanicId: string | null; mechanicName: string | null }
    to: { startAt: string; endAt: string; mechanicId: string | null; mechanicName: string | null; bayId: string | null }
  }>
  unplaced: Array<{ slotId: string; label: string }>
}
