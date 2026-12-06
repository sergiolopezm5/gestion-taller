import type { ShopDay, ShopDayArrival, ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import {
  deadlineTone,
  formatClock,
  formatCountdown,
  formatDurationShort,
  formatRelativeDateTime,
  type DeadlineTone,
} from '@/shared/lib/date-time'

/**
 * Vista "Hoy": el recorrido del coche en el día. Cada coche aparece una sola
 * vez, en la etapa en la que está: llega → se trabaja → se entrega.
 */

export type ArrivalItem =
  | {
      kind: 'appointment'
      key: string
      startAt: string | null
      arrival: ShopDayArrival
      /** Cita de solo día: se espera en algún momento del día. Va agrupada arriba, como «Sin hora». */
      dayOnly?: boolean
    }
  /** OT con trabajo hoy y el coche todavía fuera del taller (sin cita pendiente). */
  | { kind: 'check-in'; key: string; startAt: string | null; vehicle: ShopDayVehicle }

export type TodayBoardData = {
  arrivals: ArrivalItem[]
  onSite: ShopDayVehicle[]
  ready: ShopDayVehicle[]
}

const CLOSED_STATUSES = new Set(['DELIVERED', 'CANCELLED'])
/** Margen antes de avisar de que un trabajo debía haber empezado. */
const LATE_START_GRACE_MS = 15 * 60_000

function byTime(a: string | null, b: string | null) {
  if (!a && !b) return 0
  if (!a) return 1
  if (!b) return -1
  return new Date(a).getTime() - new Date(b).getTime()
}

/** La llegada es de solo día. Nunca se deduce de `startAt`. */
export function isDayOnlyArrival(item: ArrivalItem) {
  return item.kind === 'appointment' && Boolean(item.dayOnly)
}

export function buildTodayBoard(day: ShopDay, now = new Date()): TodayBoardData {
  const withoutTime = day.arrivalsWithoutTime ?? []
  // Las OT de las llegadas sin hora tampoco salen como «registrar entrada».
  const arrivalOrders = new Set([...day.arrivals, ...withoutTime].map((arrival) => arrival.workOrderId).filter(Boolean))
  const timed: ArrivalItem[] = day.arrivals.map((arrival) => ({
    kind: 'appointment',
    key: `appointment:${arrival.appointmentId}`,
    startAt: arrival.startAt,
    arrival,
  }))
  const dayOnly: ArrivalItem[] = withoutTime.map((arrival) => ({
    kind: 'appointment',
    key: `appointment:${arrival.appointmentId}:sin-hora`,
    startAt: null,
    arrival,
    dayOnly: true,
  }))
  const arrivals: ArrivalItem[] = [...timed]
  const onSite: ShopDayVehicle[] = []
  const ready: ShopDayVehicle[] = []

  for (const vehicle of day.vehicles) {
    if (CLOSED_STATUSES.has(vehicle.status)) continue
    if (vehicle.status === 'DONE') {
      ready.push(vehicle)
      continue
    }
    if (!vehicle.isOnSite && arrivalOrders.has(vehicle.workOrderId)) continue // ya sale como llegada
    if (day.isWorkDay && !vehicle.isOnSite) {
      arrivals.push({
        kind: 'check-in',
        key: `check-in:${vehicle.workOrderId}`,
        startAt: vehicle.plannedSlot?.startAt ?? null,
        vehicle,
      })
      continue
    }
    onSite.push(vehicle)
  }

  arrivals.sort((a, b) => byTime(a.startAt, b.startAt))
  // «Sin hora» arriba (como en la TV): hay que recibirlas en algún momento del día.
  arrivals.unshift(...dayOnly)
  // Primero lo que pide atención; dentro, el orden de urgencia del servidor.
  const attention = new Map(onSite.map((vehicle) => [vehicle.workOrderId, vehicleSituation(vehicle, now).needsAttention]))
  onSite.sort((a, b) => Number(attention.get(b.workOrderId)) - Number(attention.get(a.workOrderId)))
  return { arrivals, onSite, ready }
}

export type SituationTone = 'working' | 'paused' | 'blocked' | 'unplanned' | 'late-start' | 'planned'

export type VehicleSituation = {
  tone: SituationTone
  text: string
  detail: string | null
  needsAttention: boolean
  /** Le falta fecha: se ofrece "Planificar". */
  needsPlanning: boolean
}

/** "hoy 12:00" → "a las 12:00"; "mañana 09:00", "lun 16 nov · 09:00". */
function when(value: string, now: Date) {
  const text = formatRelativeDateTime(value, now)
  return text.startsWith('Hoy ') ? `a las ${text.slice(4)}` : text.charAt(0).toLowerCase() + text.slice(1)
}

/** Una frase que dice en qué está el coche. */
export function vehicleSituation(vehicle: ShopDayVehicle, now = new Date()): VehicleSituation {
  const base = { detail: null, needsAttention: false, needsPlanning: false }
  if (vehicle.runningTimer) {
    return {
      ...base,
      tone: 'working',
      text: `${vehicle.runningTimer.userName ?? 'Alguien'} trabajando`,
      detail: `desde las ${formatClock(vehicle.runningTimer.since)}`,
    }
  }
  if (vehicle.status === 'WAITING_PARTS') {
    const parts = vehicle.pendingPurchaseLines
    return {
      ...base,
      tone: 'blocked',
      text: 'Esperando piezas',
      detail: vehicle.blockedReason || (parts ? `${parts} pieza${parts === 1 ? '' : 's'} pendiente${parts === 1 ? '' : 's'}` : null),
      needsAttention: true,
    }
  }
  if (vehicle.status === 'PENDING_APPROVAL') {
    return {
      ...base,
      tone: 'blocked',
      text: 'Esperando aprobación del cliente',
      detail: vehicle.blockedReason || null,
      needsAttention: true,
    }
  }
  const slot = vehicle.plannedSlot
  const mechanic = slot?.mechanicName ? ` · ${slot.mechanicName}` : ''
  if (vehicle.status === 'IN_PROGRESS' || slot?.status === 'IN_PROGRESS') {
    const next = slot && slot.status === 'PLANNED' ? `sigue ${when(slot.startAt, now)}${mechanic}` : null
    return { ...base, tone: 'paused', text: 'En pausa', detail: next }
  }
  if (slot) {
    const late = new Date(slot.startAt).getTime() < now.getTime() - LATE_START_GRACE_MS
    // Planificado en parte: quedan trabajos (servicios) por organizar.
    const unplanned = vehicle.unplannedJobs ?? 0
    const rest = unplanned > 0 ? `+${unplanned} trabajo${unplanned === 1 ? '' : 's'} sin planificar` : null
    const detail = [slot.mechanicName, rest].filter(Boolean).join(' · ') || null
    return late
      ? { ...base, tone: 'late-start', text: `Debía empezar ${when(slot.startAt, now)}`, detail, needsAttention: true, needsPlanning: unplanned > 0 }
      : { ...base, tone: 'planned', text: `Planificado ${when(slot.startAt, now)}`, detail, needsPlanning: unplanned > 0 }
  }
  return {
    ...base,
    tone: 'unplanned',
    text: vehicle.unscheduledSlots > 0 ? 'Trabajo sin fecha' : 'Sin planificar',
    needsAttention: true,
    needsPlanning: true,
  }
}

export type DeliveryInfo = { text: string; tone: DeadlineTone }

/** Fecha de entrega prometida, con semáforo. */
export function deliveryInfo(vehicle: Pick<ShopDayVehicle, 'promisedAt' | 'isOverdue'>, now = new Date()): DeliveryInfo | null {
  if (!vehicle.promisedAt) return null
  const tone = vehicle.isOverdue ? 'late' : (deadlineTone(vehicle.promisedAt, now) ?? 'ok')
  const at = formatRelativeDateTime(vehicle.promisedAt, now)
  const atLower = at.charAt(0).toLowerCase() + at.slice(1)
  if (tone === 'late') return { tone, text: `Entrega con retraso · era ${atLower}` }
  if (tone === 'soon') return { tone, text: `Entrega ${formatCountdown(vehicle.promisedAt, now)}` }
  return { tone, text: `Entrega ${atLower}` }
}

/** Título que se enseña de la OT: el suyo o, si no, el primer trabajo (null si no hay ninguno). */
export function vehicleTitle(vehicle: Pick<ShopDayVehicle, 'title' | 'jobs'>) {
  return vehicle.title?.trim() || vehicle.jobs[0]?.name || null
}

/** "Cambio de aceite" / "3 trabajos · 2 h". */
export function arrivalJobsSummary(arrival: ShopDayArrival) {
  const minutes = arrival.jobs.reduce((sum, job) => sum + job.durationMinutes, 0)
  if (arrival.jobs.length <= 1) return minutes ? formatDurationShort(minutes) : null
  return `${arrival.jobs.length} trabajos · ${formatDurationShort(minutes)}`
}
