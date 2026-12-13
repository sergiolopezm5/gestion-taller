import type { ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import { formatClock, formatRelativeDateTime, formatRelativeDay } from '@/shared/lib/date-time'

/** Alto de cada línea de trabajo (rem). Todas iguales: así se sabe cuántas caben. */
export const JOB_LINE_REM = 2.1

/** Tamaño orientativo de una tarjeta (rem), para decidir columnas y filas de la rejilla. */
export const CARD_TARGET = { width: 30, height: 21 }

/** Cada parte de la lista de una tarjeta se ve como mínimo estos segundos. */
export const MIN_JOB_PART_SECONDS = 10

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** Hora si es hoy; si no, "Mañana 12:00" o "jue 19 nov · 12:00". */
export function tvWhen(value: string, now: Date) {
  const date = new Date(value)
  return sameDay(date, now) ? formatClock(date) : formatRelativeDateTime(date, now)
}

/** Día ("" si es hoy, "mañana", "jue 19 nov") y hora por separado, para la salida. */
export function tvDayAndTime(value: string, now: Date) {
  const date = new Date(value)
  const day = sameDay(date, now) ? '' : formatRelativeDay(date, now).toLowerCase()
  return { day, time: formatClock(date) }
}

/** Antes de hoy (una visita que no se hizo). */
export function isBeforeToday(value: string, now: Date) {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  return new Date(value).getTime() < start.getTime()
}

/** El servicio principal sin nombre (D-312) no es un trabajo con nombre propio: es la OT entera. */
export function isPlaceholderJob(name: string) {
  return name.trim() === ''
}

/**
 * Reparte las líneas pendientes de una tarjeta en el hueco que tiene (`slots`
 * líneas). Si no caben, se dividen en partes que se van alternando; la última
 * línea de cada parte dice cuál se está viendo.
 */
export function splitJobLines<T>(lines: T[], slots: number): T[][] {
  if (lines.length <= slots) return [lines]
  const perPart = Math.max(1, slots - 1)
  const parts: T[][] = []
  for (let i = 0; i < lines.length; i += perPart) parts.push(lines.slice(i, i + perPart))
  return parts
}

/** Con franja de urgencia (la zona de trabajos es algo más baja). */
export function isFlagged(vehicle: ShopDayVehicle) {
  return vehicle.priority === 'URGENT' || vehicle.priority === 'HIGH'
}

export type CardLine =
  | { key: string; kind: 'job'; state: 'working' | 'pending'; name: string; who: string | null; when: string | null }
  | { key: string; kind: 'check'; name: string; urgent: number; attention: number }
  | { key: string; kind: 'empty' }

/**
 * Solo lo pendiente: trabajos sin terminar e inspecciones sin completar (lo
 * hecho no se lista). Sin `now` no se calculan las horas.
 */
export function cardLines(vehicle: ShopDayVehicle, now?: Date): CardLine[] {
  const when = (value: string) => (now ? tvWhen(value, now) : value)
  const real = vehicle.jobs.filter((job) => !isPlaceholderJob(job.name))
  const lines: CardLine[] = []
  if (real.length === 0) {
    // Solo el servicio principal sin nombre: el trabajo es la OT entera.
    const placeholder = vehicle.jobs[0]
    if (!placeholder?.done) {
      const planned = vehicle.plannedSlot
      const upcoming = planned && now && !isBeforeToday(planned.startAt, now) ? planned : null
      lines.push({
        key: placeholder?.id ?? 'whole',
        kind: 'job',
        state: vehicle.runningTimer ? 'working' : 'pending',
        name: vehicle.title?.trim() || 'Trabajo sin detallar',
        who: vehicle.runningTimer?.userName ?? upcoming?.mechanicName ?? placeholder?.mechanicName ?? null,
        when: upcoming && !vehicle.runningTimer ? when(upcoming.startAt) : null,
      })
    }
  } else {
    for (const job of real) {
      if (job.done) continue
      lines.push({
        key: job.id,
        kind: 'job',
        state: job.inProgress ? 'working' : 'pending',
        name: job.name,
        who: job.mechanicName ?? null,
        when: job.plannedAt ? when(job.plannedAt) : null,
      })
    }
  }
  for (const inspection of vehicle.inspections ?? []) {
    if (inspection.status === 'COMPLETED') continue
    lines.push({ key: `check-${inspection.id}`, kind: 'check', name: inspection.name, urgent: inspection.urgent, attention: inspection.attention })
  }
  return lines.length ? lines : [{ key: 'empty', kind: 'empty' }]
}

/** Líneas pendientes de una OT (para decidir si su tarjeta ocupa dos filas). */
export function pendingLineCount(vehicle: ShopDayVehicle) {
  return cardLines(vehicle).length
}

/** Partes en que se divide la lista de una tarjeta con `slots` líneas. */
export function cardParts(vehicle: ShopDayVehicle, slots: number, now?: Date) {
  return splitJobLines(cardLines(vehicle, now), slots)
}
