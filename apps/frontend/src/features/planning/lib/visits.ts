import type { SlotSyncItem, WorkSlot, WorkSlotStatus } from '@/features/planning/model/types'
import { formatClock, formatRelativeDay } from '@/shared/lib/date-time'

/** Una visita (slot de trabajo) mientras se edita en un formulario. */
export type VisitDraft = {
  /** Clave local estable (id del slot si ya existe). */
  key: string
  /** Id del slot guardado; ausente en las visitas nuevas. */
  id?: string
  label: string
  durationMinutes: number
  /** El usuario cambió la duración a mano (si no, la primera sigue a los servicios). */
  durationTouched?: boolean
  requiresBay: boolean
  /** YYYY-MM-DD (vacío = sin fecha). */
  date: string
  /** HH:mm (vacío = sin hora). */
  time: string
  mechanicId: string | null
  bayId: string | null
  status?: WorkSlotStatus
  notes?: string | null
}

const pad = (n: number) => String(n).padStart(2, '0')

export function newVisitKey() {
  return `visit-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

/** Fecha y hora locales de un instante ISO. */
export function localDateTimeParts(value: string | Date | null | undefined) {
  if (!value) return { date: '', time: '' }
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return { date: '', time: '' }
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  }
}

export function newVisit(partial: Partial<VisitDraft> = {}): VisitDraft {
  return {
    key: newVisitKey(),
    label: '',
    durationMinutes: 60,
    requiresBay: false,
    date: '',
    time: '',
    mechanicId: null,
    bayId: null,
    ...partial,
  }
}

export function visitFromSlot(slot: WorkSlot): VisitDraft {
  return {
    key: slot.id,
    id: slot.id,
    label: slot.label,
    durationMinutes: slot.durationMinutes,
    durationTouched: true,
    requiresBay: slot.requiresBay,
    ...localDateTimeParts(slot.startAt),
    mechanicId: slot.mechanic?.id ?? null,
    bayId: slot.bay?.id ?? null,
    status: slot.status,
    notes: slot.notes,
  }
}

/** Visita empezada o terminada: no se puede reprogramar. */
export function isVisitLocked(visit: Pick<VisitDraft, 'status'>) {
  return visit.status === 'IN_PROGRESS' || visit.status === 'DONE'
}

export function isVisitDated(visit: Pick<VisitDraft, 'date' | 'time'>) {
  return Boolean(visit.date && visit.time)
}

/** Instante ISO (UTC) de la fecha y hora locales de la visita. */
export function visitStartIso(visit: Pick<VisitDraft, 'date' | 'time'>) {
  if (!isVisitDated(visit)) return null
  const date = new Date(`${visit.date}T${visit.time}`)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export function visitToSyncItem(visit: VisitDraft, fallbackLabel = 'Trabajo'): SlotSyncItem {
  return {
    ...(visit.id ? { id: visit.id } : {}),
    label: visit.label.trim() || fallbackLabel,
    durationMinutes: Math.max(5, Math.round(visit.durationMinutes)),
    requiresBay: visit.requiresBay,
    startAt: visitStartIso(visit),
    mechanicId: visit.mechanicId,
    bayId: visit.bayId,
    ...(visit.notes !== undefined ? { notes: visit.notes } : {}),
  }
}

/** Errores por visita (clave → mensaje). */
export function validateVisits(visits: VisitDraft[], options: { requireDated?: boolean } = {}) {
  const errors: Record<string, string> = {}
  for (const visit of visits) {
    if (visit.durationMinutes < 5) errors[visit.key] = 'La duración mínima es de 5 minutos.'
    else if (visit.date && !visit.time) errors[visit.key] = 'Elige la hora o pulsa un hueco libre en la agenda del día.'
    else if (!visit.date && visit.time) errors[visit.key] = 'Falta la fecha.'
  }
  if (options.requireDated && visits.length > 0 && !visits.some((visit) => isVisitDated(visit) || isVisitLocked(visit))) {
    errors[visits[0].key] = errors[visits[0].key] ?? 'Indica el día y la hora de la primera visita (o pulsa un hueco libre).'
  }
  return errors
}

/** Divide una visita demasiado larga en varias de como mucho `maxMinutes`. */
export function splitVisit(visit: VisitDraft, maxMinutes: number): VisitDraft[] {
  const parts = Math.max(2, Math.ceil(visit.durationMinutes / Math.max(30, maxMinutes)))
  const base = Math.floor(visit.durationMinutes / parts / 5) * 5
  const label = visit.label.trim() || 'Trabajo'
  return Array.from({ length: parts }, (_, index) =>
    newVisit({
      ...visit,
      key: index === 0 ? visit.key : newVisitKey(),
      id: index === 0 ? visit.id : undefined,
      label: `${label} (${index + 1}/${parts})`,
      durationMinutes: index === parts - 1 ? visit.durationMinutes - base * (parts - 1) : base,
      durationTouched: true,
      date: index === 0 ? visit.date : '',
      time: index === 0 ? visit.time : '',
    }),
  )
}

/** "jue 13 nov · 10:00–12:00" o "Sin fecha". */
export function formatVisitWhen(slot: Pick<WorkSlot, 'startAt' | 'endAt'>) {
  if (!slot.startAt) return 'Sin fecha'
  const range = slot.endAt ? `${formatClock(slot.startAt)}–${formatClock(slot.endAt)}` : formatClock(slot.startAt)
  return `${formatRelativeDay(slot.startAt)} · ${range}`
}

/** Orden de las visitas: primero las que tienen fecha (por hora) y después las que no. */
export function sortVisits<T extends Pick<WorkSlot, 'startAt'>>(slots: T[]) {
  return [...slots].sort(
    (a, b) => (a.startAt ? new Date(a.startAt).getTime() : Infinity) - (b.startAt ? new Date(b.startAt).getTime() : Infinity),
  )
}
