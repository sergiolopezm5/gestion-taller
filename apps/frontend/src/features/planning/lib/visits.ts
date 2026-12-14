import type { SlotSyncItem, WorkSlot, WorkSlotStatus } from '@/features/planning/model/types'
import { formatSlotWhen, isDayOnly, parseLocalDate } from '@/shared/lib/date-time'

/** Una visita (slot de trabajo) mientras se edita en un formulario. */
export type VisitDraft = {
  /** Clave local estable (id del slot si ya existe). */
  key: string
  /** Id del slot guardado; ausente en las visitas nuevas. */
  id?: string
  label: string
  durationMinutes: number
  /**
   * El usuario cambió la duración a mano en esta sesión. Si no, la visita sigue a los servicios:
   * al crear, la primera dura lo que suman; al editar, la única visita editable crece o mengua lo que cambian.
   */
  durationTouched?: boolean
  /** Duración sin el mínimo de 5 min mientras sigue a los servicios al editar (para no acumular el redondeo). */
  followMinutes?: number
  requiresBay: boolean
  /** YYYY-MM-DD (vacío = sin fecha). */
  date: string
  /** HH:mm. Vacío con `date` = visita de solo día (se manda como `scheduledDate`, D-362). */
  time: string
  mechanicId: string | null
  bayId: string | null
  status?: WorkSlotStatus
  notes?: string | null
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Límite del nombre de una visita (`WorkSlotInputDto.label`, D-363). */
export const VISIT_LABEL_MAX = 200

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
  const dayOnlyParts = isDayOnly(slot) && slot.scheduledDate ? { date: slot.scheduledDate, time: '' } : null
  return {
    key: slot.id,
    id: slot.id,
    label: slot.label,
    durationMinutes: slot.durationMinutes,
    requiresBay: slot.requiresBay,
    ...(dayOnlyParts ?? localDateTimeParts(slot.startAt)),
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

/** Visita con día y hora (la única que se comprueba contra la agenda). */
export function isVisitDated(visit: Pick<VisitDraft, 'date' | 'time'>) {
  return Boolean(visit.date && visit.time)
}

/** Visita de solo día: tiene fecha y no tiene hora (no hay interruptor, D-362). */
export function isVisitDayOnly(visit: Pick<VisitDraft, 'date' | 'time'>) {
  return Boolean(visit.date && !visit.time)
}

/** Visita colocada en la agenda: con hora o solo con día. */
export function isVisitPlaced(visit: Pick<VisitDraft, 'date' | 'time'>) {
  return Boolean(visit.date)
}

/** Cambios al borrar la hora: queda de solo día y sin elevador asignado (la necesidad de elevador se conserva para cuando tenga hora). */
export function clearVisitTime(): Pick<VisitDraft, 'time' | 'bayId'> {
  return { time: '', bayId: null }
}

/** Instante ISO (UTC) de la fecha y hora locales de la visita. */
export function visitStartIso(visit: Pick<VisitDraft, 'date' | 'time'>) {
  if (!isVisitDated(visit)) return null
  const date = new Date(`${visit.date}T${visit.time}`)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/**
 * Visita para guardar. Sin hora: `scheduledDate` y nada de `startAt`, `autoPlace` ni `bayId`
 * (el backend rechaza el elevador en una visita de solo día).
 */
export function visitToSyncItem(visit: VisitDraft, fallbackLabel = 'Trabajo'): SlotSyncItem {
  const dayOnly = isVisitDayOnly(visit)
  return {
    ...(visit.id ? { id: visit.id } : {}),
    label: visit.label.trim() || fallbackLabel,
    durationMinutes: Math.max(5, Math.round(visit.durationMinutes)),
    requiresBay: visit.requiresBay,
    ...(dayOnly ? { scheduledDate: visit.date } : { startAt: visitStartIso(visit) }),
    mechanicId: visit.mechanicId,
    ...(dayOnly ? {} : { bayId: visit.bayId }),
    ...(visit.notes !== undefined ? { notes: visit.notes } : {}),
  }
}

/** Errores por visita (clave → mensaje). */
export function validateVisits(visits: VisitDraft[], options: { requireDated?: boolean } = {}) {
  const errors: Record<string, string> = {}
  for (const visit of visits) {
    if (visit.durationMinutes < 5) errors[visit.key] = 'La duración mínima es de 5 minutos.'
    else if (!visit.date && visit.time) errors[visit.key] = 'Falta la fecha.'
  }
  if (options.requireDated && visits.length > 0 && !visits.some((visit) => isVisitPlaced(visit) || isVisitLocked(visit))) {
    errors[visits[0].key] = errors[visits[0].key] ?? 'Indica al menos el día de la primera visita (la hora es opcional).'
  }
  return errors
}

/** Divide una visita demasiado larga en varias de como mucho `maxMinutes`. */
export function splitVisit(visit: VisitDraft, maxMinutes: number): VisitDraft[] {
  const parts = Math.max(2, Math.ceil(visit.durationMinutes / Math.max(30, maxMinutes)))
  const base = Math.floor(visit.durationMinutes / parts / 5) * 5
  const label = visit.label.trim() || 'Trabajo'
  return Array.from({ length: parts }, (_, index) => {
    const suffix = ` (${index + 1}/${parts})`
    const room = VISIT_LABEL_MAX - suffix.length
    return newVisit({
      ...visit,
      key: index === 0 ? visit.key : newVisitKey(),
      id: index === 0 ? visit.id : undefined,
      label: `${label.length > room ? `${label.slice(0, room - 1)}…` : label}${suffix}`,
      durationMinutes: index === parts - 1 ? visit.durationMinutes - base * (parts - 1) : base,
      durationTouched: true,
      date: index === 0 ? visit.date : '',
      time: index === 0 ? visit.time : '',
    })
  })
}

/** "jue 13 nov · 10:00–12:00", "jue 13 nov · sin hora" o "Sin fecha". */
export function formatVisitWhen(slot: Pick<WorkSlot, 'startAt' | 'endAt'> & Partial<Pick<WorkSlot, 'scheduledDate' | 'timing'>>) {
  return formatSlotWhen(slot)
}

/** Instante de orden de una visita: las de solo día van antes que las de su mismo día con hora. */
function sortKey(slot: Pick<WorkSlot, 'startAt'> & Partial<Pick<WorkSlot, 'scheduledDate' | 'timing'>>) {
  if (isDayOnly(slot) && slot.scheduledDate) return parseLocalDate(slot.scheduledDate).getTime()
  return slot.startAt ? new Date(slot.startAt).getTime() : Infinity
}

/** Orden de las visitas: primero las que tienen fecha (por hora; sin hora al principio del día) y después las que no. */
export function sortVisits<T extends Pick<WorkSlot, 'startAt'> & Partial<Pick<WorkSlot, 'scheduledDate' | 'timing'>>>(slots: T[]) {
  return [...slots].sort((a, b) => sortKey(a) - sortKey(b))
}
