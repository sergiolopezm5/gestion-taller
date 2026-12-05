import type { WorkOrderPriority, WorkOrderStatus } from '@/features/workOrders/model/types'

export type AgendaMode = 'CAPACITY' | 'MECHANICS' | 'BAYS' | 'MIXED'
export type BayType = 'LIFT' | 'PIT' | 'BOX' | 'OTHER'
export type WorkSlotStatus = 'UNSCHEDULED' | 'PLANNED' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'
export type WorkSlotWaitingReason = 'PARTS' | 'APPROVAL' | 'OTHER'
/** CONFIRMED ya no se usa (se conserva por compatibilidad con datos antiguos). */
export type AppointmentStatus = 'SCHEDULED' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW'
export type BreakPolicy = 'MOVE_TO_NEXT_SPAN' | 'SPLIT_ACROSS_BREAK'

/** Con hora, solo el día o sin fecha (el backend lo calcula; nunca se deduce de `startAt`). */
export type WorkTiming = 'TIMED' | 'DAY_ONLY' | 'UNSCHEDULED'

export type ScheduleSpan = { start: string; end: string }
/** Claves '1'..'7' (lunes..domingo). */
export type WeeklySchedule = Record<string, ScheduleSpan[]>

export type Bay = {
  id: string
  name: string
  type: BayType
  isActive: boolean
  position: number
}

export type CapacityResources = {
  mode: AgendaMode
  effectiveMode: AgendaMode
  timeZone: string
  slotMinutes: number
  parallelCapacity: number
  breakPolicy?: BreakPolicy
  shopSchedule: WeeklySchedule
  mechanics: Array<{ id: string; name: string; color: string | null; productivityPercent: number; schedule: WeeklySchedule }>
  bays: Array<{ id: string; name: string; type: BayType }>
}

export type CapacityLane = {
  id: string
  kind: 'POOL' | 'MECHANIC' | 'BAY'
  name: string
  color: string | null
  availableMinutes: number
  bookedMinutes: number
  working: Array<{ start: string; end: string }>
}

export type CapacityDay = {
  date: string
  isClosed: boolean
  availableMinutes: number
  bookedMinutes: number
  /** Minutos de citas de día sin hora (no ocupan carril). */
  dayOnlyMinutes?: number
  /** `bookedMinutes` + `dayOnlyMinutes`: lo que usa `loadPercent`. */
  totalMinutes?: number
  overflowMinutes: number
  overbookedMinutes?: number
  outsideHoursMinutes?: number
  overbooked?: boolean
  loadPercent: number
  lanes: CapacityLane[]
}

export type CapacityDaysResponse = {
  mode: AgendaMode
  effectiveMode: AgendaMode
  timeZone: string
  slotMinutes: number
  days: CapacityDay[]
}

export type SlotSuggestion = {
  date: string
  startAt: string
  endAt: string
  mechanicId: string | null
  mechanicName: string | null
  bayId: string | null
  bayName: string | null
  laneId: string
  crossesBreak?: boolean
  gapStart?: string | null
  gapEnd?: string | null
  gapMinutes?: number | null
}

export type SuggestionsResponse = {
  mode: string
  durationMinutes: number
  breakPolicy?: BreakPolicy
  suggestions: SlotSuggestion[]
  reason: 'TOO_LONG_FOR_A_DAY' | null
  maxDailyMinutes: number
}

export type PlacementConflictCode =
  | 'SHOP_CLOSED'
  | 'SPANS_DAYS'
  | 'OUTSIDE_HOURS'
  | 'CROSSES_BREAK'
  | 'MECHANIC_ABSENT'
  | 'MECHANIC_BUSY'
  | 'BAY_BUSY'
  | 'CAPACITY_FULL'
  | 'NO_BAY_FREE'
  | 'DAY_OVERLOADED'

export type PlacementConflict = {
  code: PlacementConflictCode
  message: string
  /** Solo informativo (p. ej. continúa tras el descanso): no pide confirmación. */
  info?: boolean
  range?: { start: string; end: string }
  slotIds?: string[]
}

export type PlacementCheckItem = {
  key: string
  slotId?: string
  startAt: string
  endAt?: string
  durationMinutes?: number
  mechanicId?: string
  bayId?: string
  requiresBay?: boolean
  label?: string
}

export type PlacementCheckResult = {
  items: Array<{ key: string; startAt: string; endAt: string; conflicts: PlacementConflict[] }>
}

export type TimeRange = { start: string; end: string }

export type DayPlanItem = {
  slotId: string
  label: string
  status: WorkSlotStatus
  isPinned: boolean
  start: string
  end: string
  segments: TimeRange[]
  durationMinutes: number
  isExcluded: boolean
  requiresBay: boolean
  appointment: { id: string; title: string; status: AppointmentStatus } | null
  workOrder: { id: string; internalNumber: string } | null
  vehicle: { plate: string | null; label: string | null }
  customerName: string | null
  mechanic: { id: string; name: string | null } | null
  bay: { id: string; name: string } | null
  conflicts: PlacementConflictCode[]
}

export type DayPlanGap = TimeRange & {
  minutes: number
  freeLanes: { min: number; max: number }
  totalLanes: number
  freeResources: Array<{ id: string; name: string }>
  fit: {
    start: string
    end: string
    mechanicId: string | null
    mechanicName: string | null
    bayId: string | null
    bayName: string | null
    crossesBreak: boolean
  } | null
}

export type DayPlan = {
  date: string
  timeZone: string
  mode: AgendaMode
  effectiveMode: AgendaMode
  slotMinutes: number
  breakPolicy: BreakPolicy
  isClosed: boolean
  isToday: boolean
  isPast: boolean
  shop: { spans: TimeRange[]; working: TimeRange[]; breaks: TimeRange[] }
  closures: Array<TimeRange & { id: string; title: string }>
  absences: Array<TimeRange & { id: string; title: string; mechanicId: string | null; bayId: string | null }>
  resources: Array<{
    id: string
    kind: 'POOL' | 'MECHANIC' | 'BAY'
    name: string
    color: string | null
    working: TimeRange[]
    free: TimeRange[]
    availableMinutes: number
    bookedMinutes: number
  }>
  items: DayPlanItem[]
  /** Visitas del día sin hora (aparte de los huecos). */
  dayOnlyItems?: WorkSlot[]
  gaps: DayPlanGap[]
  load: {
    availableMinutes: number
    bookedMinutes: number
    dayOnlyMinutes?: number
    totalMinutes?: number
    freeMinutes: number
    overbookedMinutes: number
    outsideHoursMinutes: number
    loadPercent: number
  }
  overbooked: boolean
  overbookedRanges: Array<TimeRange & { demand: number; capacity: number }>
  request: {
    durationMinutes: number | null
    requiresBay: boolean
    mechanicId: string | null
    reason: 'LONGER_THAN_DAY' | null
    maxDailyMinutes: number
  }
}

export type DayPlanParams = {
  date: string
  durationMinutes?: number | null
  requiresBay?: boolean
  mechanicId?: string | null
  bayId?: string | null
  excludeSlotIds?: string[]
}

/** Una visita en una sincronización completa ("Editar visitas"). */
export type SlotSyncItem = {
  id?: string
  label: string
  durationMinutes: number
  startAt?: string | null
  /** Día sin hora ('AAAA-MM-DD'); excluyente con `startAt`, `autoPlace` y `bayId`. */
  scheduledDate?: string | null
  mechanicId?: string | null
  bayId?: string | null
  requiresBay?: boolean
  notes?: string | null
  autoPlace?: boolean
}

export type WriteWarnings = {
  warnings?: string[]
  conflicts?: Record<string, PlacementConflict[]>
}

export type SuggestParams = {
  durationMinutes: number
  fromDate?: string
  mechanicId?: string
  requiresBay?: boolean
  preference?: 'AM' | 'PM' | 'ANY'
  limit?: number
  horizonDays?: number
  excludeSlotIds?: string[]
}

export type WorkSlot = {
  id: string
  label: string
  startAt: string | null
  endAt: string | null
  /** Día de una visita sin hora ('AAAA-MM-DD'); null si tiene hora o no tiene día. */
  scheduledDate: string | null
  timing: WorkTiming
  durationMinutes: number
  status: WorkSlotStatus
  isPinned: boolean
  waitingReason: WorkSlotWaitingReason | null
  requiresBay: boolean
  notes: string | null
  /** Trabajos enlazados a la visita (sin ninguno: visita general de su cita u orden). */
  jobs?: Array<{ id: string; name: string; done: boolean }>
  /** Cuántos trabajos se separarían con "Separar por trabajos". */
  splittableJobs?: number
  startedAt: string | null
  completedAt: string | null
  appointmentId: string | null
  workOrderId: string | null
  mechanic: { id: string; name: string | null; color: string | null } | null
  bay: { id: string; name: string; type: BayType } | null
  vehicle: { plate: string | null; label: string | null }
  customer: { name: string | null; phone: string | null }
  appointment: {
    id: string
    status: AppointmentStatus
    title: string
    notes: string | null
    /** Fecha de la cita (su primera visita con fecha). */
    startAt?: string
    scheduledDate?: string | null
    timing?: WorkTiming
    jobs: Array<{ id: string; name: string; durationMinutes: number }>
  } | null
  workOrder: {
    id: string
    internalNumber: string
    status: WorkOrderStatus
    priority: WorkOrderPriority
    promisedAt: string | null
    isOnSite: boolean
  } | null
  warnings?: string[]
}

export type WorkSlotInput = {
  label: string
  durationMinutes: number
  startAt?: string | null
  /** Día sin hora ('AAAA-MM-DD'); null quita el día. Excluyente con `startAt`. */
  scheduledDate?: string | null
  mechanicId?: string | null
  bayId?: string | null
  requiresBay?: boolean
  notes?: string | null
  autoPlace?: boolean
}

export type CreateWorkSlotDto = WorkSlotInput & {
  workOrderId?: string
  appointmentId?: string
  /** Trabajos que cubre (se sacan de la visita en la que estuvieran). Vacío: la OT o cita entera. */
  jobIds?: string[]
}

export type UpdateWorkSlotDto = Partial<Omit<WorkSlotInput, 'autoPlace'>> & {
  endAt?: string
  isPinned?: boolean
}

export type WorkSlotBacklog = {
  slots: WorkSlot[]
  unplannedWorkOrders: Array<{
    id: string
    internalNumber: string
    status: WorkOrderStatus
    priority: WorkOrderPriority
    promisedAt: string | null
    plate: string | null
    vehicleLabel: string | null
    customerName: string | null
    remainingMinutes: number
  }>
}
