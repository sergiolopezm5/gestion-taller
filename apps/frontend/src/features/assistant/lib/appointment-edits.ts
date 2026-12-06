import { isDefaultTime, validateClockNotes, validateJobs, type JobView, type Validated } from '@/features/assistant/lib/draft-edits'
import { formatDayOnly, parseLocalDate } from '@/shared/lib/date-time'
import type { ActionDoubt, AppointmentRef, AppointmentStatus, DraftAction, PatchJob, ResolvedPatch } from '@/features/assistant/model/types'

/**
 * Lógica pura de las acciones de cita (sin React): lectura de `resolved`, «Otra hora» en la zona
 * del taller, construcción del PATCH y textos. Contrato: T-0023 y T-0024 `contrato.md`.
 */

type WithResolved = Pick<DraftAction, 'resolved'>

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

// ---------------------------------------------------------------- lectura de `resolved`

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

export interface SlotView {
  id: string
  /** `null` en el hueco sin hora (solo día). */
  startAt: string | null
  endAt: string | null
  /** `AAAA-MM-DD` del hueco sin hora; `null` si tiene hora. */
  scheduledDate: string | null
  mechanicId: string | null
  bayId: string | null
  label: string
}

/** Hueco elegido (`resolved.slot`), con hora o sin hora (solo día); `null` si todavía no hay. */
export function readSlot(action: WithResolved): SlotView | null {
  const slot = record(action.resolved?.slot)
  const id = text(slot?.id)
  const startAt = text(slot?.startAt)
  const day = text(slot?.scheduledDate)
  if (!slot || !id || (!startAt && !day)) return null
  return {
    id,
    startAt,
    endAt: startAt ? (text(slot.endAt) ?? startAt) : null,
    scheduledDate: startAt ? null : day!.slice(0, 10),
    mechanicId: text(slot.mechanicId),
    bayId: text(slot.bayId),
    label: text(slot.label) ?? '',
  }
}

/** Día (`AAAA-MM-DD`) de una cita sin hora: el hueco trae `scheduledDate` y ningún `startAt`. */
export function readSlotDayOnly(action: WithResolved): string | null {
  const slot = record(action.resolved?.slot)
  const day = text(slot?.scheduledDate)
  if (!slot || !day || text(slot.startAt)) return null
  return day.slice(0, 10)
}

/** `EXACT` (dictado), `SUGGESTED` (propuesto) o `CUSTOM` («Otra hora»). */
export function readSlotSource(action: WithResolved): string | null {
  return text(action.resolved?.slotSource)
}

function readRef(value: unknown): AppointmentRef | null {
  const ref = record(value)
  const id = text(ref?.id)
  if (!ref || !id) return null
  return {
    id,
    startAt: text(ref.startAt),
    endAt: text(ref.endAt),
    scheduledDate: text(ref.scheduledDate)?.slice(0, 10) ?? null,
    status: (text(ref.status) ?? 'SCHEDULED') as AppointmentStatus,
    title: text(ref.title) ?? '',
    plate: text(ref.plate),
    workOrderId: text(ref.workOrderId),
    label: text(ref.label) ?? id,
  }
}

/** Cita identificada (`resolved.appointment`). */
export function readAppointment(action: WithResolved): AppointmentRef | null {
  return readRef(action.resolved?.appointment)
}

/** Citas que se ofrecen cuando hay varias (`resolved.candidates`). */
export function readCandidates(action: WithResolved): AppointmentRef[] {
  const raw = action.resolved?.candidates
  return Array.isArray(raw) ? raw.flatMap((item) => readRef(item) ?? []) : []
}

export interface VisitView {
  startAt: string | null
  endAt: string | null
  /** `AAAA-MM-DD` si la visita es de solo día (sin hora). */
  scheduledDate: string | null
  durationMinutes: number | null
  mechanicId: string | null
}

/** Visita principal de la cita (mover y asignar). */
export function readVisit(action: WithResolved): VisitView | null {
  const visit = record(action.resolved?.visit)
  if (!visit) return null
  const minutes = visit.durationMinutes
  return {
    startAt: text(visit.startAt),
    endAt: text(visit.endAt),
    scheduledDate: text(visit.startAt) ? null : (text(visit.scheduledDate)?.slice(0, 10) ?? null),
    durationMinutes: typeof minutes === 'number' ? minutes : null,
    mechanicId: text(visit.mechanicId),
  }
}

/** Mecánico mostrado: el pedido (`resolved.mechanicId`) o, si no se pidió, el del hueco o la visita. */
export function readMechanicId(action: WithResolved): string | null {
  const requested = text(action.resolved?.mechanicId)
  if (requested) return requested
  // Un `null` fijado por el usuario («Sin asignar») manda sobre el que asigne la capacidad.
  if (action.resolved?.mechanicEdited === true) return null
  return readSlot(action)?.mechanicId ?? readVisit(action)?.mechanicId ?? null
}

/** Hay duda de mecánico abierta y todavía no se ha elegido ninguno (no es «Sin asignar»). */
export function mechanicUnset(action: Pick<DraftAction, 'resolved' | 'doubts'>): boolean {
  return action.doubts.some((doubt) => doubt.field === 'mechanicId') && !text(action.resolved?.mechanicId) && action.resolved?.mechanicEdited !== true
}

export function readMechanicLabel(action: WithResolved): string | null {
  return text(action.resolved?.mechanicLabel)
}

/** Trabajos de una cita (`resolved.jobs` con `minutes`); minutos `null` si falta el dato. */
export function readAppointmentJobs(action: WithResolved): JobView[] {
  const raw = action.resolved?.jobs
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    const job = record(item)
    const name = text(job?.name)
    if (!job || !name) return []
    return [{ name, estimatedMinutes: typeof job.minutes === 'number' ? job.minutes : null, source: text(job.source) }]
  })
}

export function readNotes(action: WithResolved): string {
  return text(action.resolved?.notes) ?? ''
}

export function hasDoubt(action: Pick<DraftAction, 'doubts'>, match: (field: string) => boolean): boolean {
  return action.doubts.some((doubt) => match(doubt.field))
}

/** ¿La duda es una lista con algo que elegir? */
export function hasOptions(doubt: ActionDoubt | null | undefined): boolean {
  return (doubt?.options?.length ?? 0) > 0
}

/** Opción marcada en una duda: solo `CHOICE` trae una elegida. */
export function selectedOptionId(doubt: ActionDoubt | null | undefined): string | null {
  return doubt?.kind === 'CHOICE' ? (doubt.defaultOptionId ?? null) : null
}

// ---------------------------------------------------------------- hora en la zona del taller

const dtfCache = new Map<string, Intl.DateTimeFormat>()

function zonedFormat(timeZone: string): Intl.DateTimeFormat {
  let format = dtfCache.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    dtfCache.set(timeZone, format)
  }
  return format
}

/** Hora de pared (en `timeZone`) de un instante, como número UTC «fingido» para poder restar. */
function wallClockAsUtc(instant: number, timeZone: string): number {
  const parts: Record<string, number> = {}
  for (const part of zonedFormat(timeZone).formatToParts(new Date(instant))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
}

function validZone(timeZone: string | null | undefined): string {
  if (timeZone) {
    try {
      zonedFormat(timeZone)
      return timeZone
    } catch {
      // Zona desconocida: se usa la del navegador.
    }
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

/**
 * Día y hora de pared en `timeZone` (`YYYY-MM-DD`, `HH:MM`) → instante ISO UTC.
 * Con el cambio de hora: una hora que no existe (salto de primavera) da `null`; una repetida
 * (retroceso de otoño) toma una de las dos (el backend valida el hueco).
 */
export function zonedToUtcIso(date: string, time: string, timeZone: string | null | undefined): string | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const clock = /^(\d{2}):(\d{2})$/.exec(time)
  if (!day || !clock) return null
  const zone = validZone(timeZone)
  const wanted = Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), Number(clock[1]), Number(clock[2]))
  // Primera aproximación con el desfase en ese momento; se corrige una vez por si cruza un cambio.
  let instant = wanted - (wallClockAsUtc(wanted, zone) - wanted)
  instant = wanted - (wallClockAsUtc(instant, zone) - instant)
  if (wallClockAsUtc(instant, zone) !== wanted) {
    // Hora repetida del otoño o cambio de desfase entre pasadas: se prueba con ±1 h.
    const alternative = [instant - 3_600_000, instant + 3_600_000].find((candidate) => wallClockAsUtc(candidate, zone) === wanted)
    if (alternative === undefined) return null
    instant = Math.min(instant, alternative)
  }
  return new Date(instant).toISOString()
}

/** Instante ISO → día y hora de pared en `timeZone` (para rellenar «Otra hora»). */
export function isoToZoned(iso: string, timeZone: string | null | undefined): { date: string; time: string } | null {
  const instant = Date.parse(iso)
  if (!Number.isFinite(instant)) return null
  const wall = new Date(wallClockAsUtc(instant, validZone(timeZone))).toISOString()
  return { date: wall.slice(0, 10), time: wall.slice(11, 16) }
}

/** «jueves 10:00» en la zona del taller (o «jueves 4 de diciembre, 10:00» con `long`). */
export function formatZonedWhen(iso: string | null | undefined, timeZone: string | null | undefined, long = false): string {
  const instant = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(instant)) return 'Sin hora'
  const zone = validZone(timeZone)
  const day = new Intl.DateTimeFormat('es-ES', {
    timeZone: zone,
    weekday: 'long',
    ...(long ? { day: 'numeric', month: 'long' } : {}),
  }).format(instant)
  const time = new Intl.DateTimeFormat('es-ES', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(instant)
  return long ? `${day}, ${time}` : `${day} ${time}`
}

/** «viernes 11»: día de la semana y número, para frases como «el viernes 11 (sin hora)». */
export function formatDayShortName(day: string): string {
  return new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric' }).format(parseLocalDate(day))
}

/** «Otro día» (sin hora): día con formato válido y no pasado en la zona del taller. */
export function validateOtherDay(date: string, timeZone: string | null | undefined, now: number = Date.now()): Validated<string> {
  if (!date) return fail('Elige el día.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parseLocalDate(date).getTime())) return fail('El día no es válido. Elige otro.')
  const today = isoToZoned(new Date(now).toISOString(), timeZone)?.date
  if (today && date < today) return fail('Ese día ya ha pasado. Elige uno futuro.')
  return { ok: true, value: date }
}

export const OTHER_TIME_STEP_MINUTES = 15

/** «Otra hora»: día y hora válidos, a cuartos de hora y no pasados; devuelve el ISO UTC para `startAt`. */
export function validateOtherTime(
  date: string,
  time: string,
  timeZone: string | null | undefined,
  now: number = Date.now(),
): Validated<string> {
  if (!date) return fail('Elige el día.')
  if (!time) return fail('Elige la hora.')
  const minutes = Number(time.slice(3, 5))
  if (!/^\d{2}:\d{2}$/.test(time) || minutes % OTHER_TIME_STEP_MINUTES !== 0) {
    return fail('La hora debe ser en cuartos: en punto, y cuarto, y media o menos cuarto.')
  }
  const iso = zonedToUtcIso(date, time, timeZone)
  if (!iso) return fail('Esa hora no existe por el cambio de hora. Elige otra.')
  if (Date.parse(iso) < now) return fail('Esa hora ya ha pasado. Elige una futura.')
  return { ok: true, value: iso }
}

// ---------------------------------------------------------------- construcción del PATCH

/** Elegir un hueco de la lista; `null` si ya es el elegido. Nunca va con `startAt`. */
export function slotPatch(action: WithResolved, slotId: string): ResolvedPatch | null {
  return readSlot(action)?.id === slotId ? null : { slotId }
}

/** «Otra hora». Nunca va con `slotId`. */
export function startAtPatch(startAt: string): ResolvedPatch {
  return { startAt }
}

/** «Otra hora» con «Sin hora»: solo el día. Nunca va con `slotId` ni `startAt`; `null` si ya es ese día sin hora. */
export function scheduledDatePatch(action: WithResolved, date: string): ResolvedPatch | null {
  return readSlotDayOnly(action) === date ? null : { scheduledDate: date }
}

/** Mecánico de crear, mover o asignar. `null` solo se permite en crear y mover (`allowNone`). */
export function mechanicPatch(action: WithResolved, mechanicId: string | null, allowNone: boolean): ResolvedPatch | null {
  if (mechanicId === null && !allowNone) return null
  return readMechanicId(action) === mechanicId ? null : { mechanicId }
}

/** Cita elegida entre las candidatas; `null` si ya es la elegida. */
export function appointmentPatch(action: WithResolved, appointmentId: string): ResolvedPatch | null {
  return readAppointment(action)?.id === appointmentId ? null : { appointmentId }
}

/** Notas de la cita (vacío las borra). */
export function appointmentNotesPatch(action: WithResolved, notes: string): ResolvedPatch | null {
  return readNotes(action) === notes ? null : { notes }
}

/** Trabajos de la cita (completos, 1 a 10); `null` si no cambia nada. */
export function appointmentJobsPatch(action: WithResolved, jobs: PatchJob[]): ResolvedPatch | null {
  const current = readAppointmentJobs(action)
  const same =
    current.length === jobs.length &&
    current.every((job, index) => job.name === jobs[index].name && job.estimatedMinutes === jobs[index].estimatedMinutes)
  return same ? null : { jobs }
}

/** Vuelve a pedir huecos o a localizar la cita (tras un `FAILED`). */
export const REFRESH_PATCH: ResolvedPatch = { refreshSlots: true }

/** Valida los trabajos de una cita: de 1 a 10. */
export function validateAppointmentJobs(jobs: ReadonlyArray<JobView>): Validated<PatchJob[]> {
  return validateJobs(jobs, 1)
}

export { validateClockNotes as validateAppointmentNotes }

// ---------------------------------------------------------------- textos

const STATUS_LABELS: Record<string, string> = {
  SCHEDULED: 'Pendiente',
  CONFIRMED: 'Confirmada',
  CANCELLED: 'Anulada',
  NO_SHOW: 'No se presentó',
}

export function appointmentStatusText(status: string): string {
  return STATUS_LABELS[status] ?? 'Pendiente'
}

const SLOT_SOURCE_LABELS: Record<string, string> = {
  EXACT: 'La hora que dijiste',
  SUGGESTED: 'Hueco propuesto',
  CUSTOM: 'Hora elegida por ti',
}

const DAY_ONLY_SOURCE_LABELS: Record<string, string> = {
  EXACT: 'El día que dijiste',
  SUGGESTED: 'El día que dijiste',
  CUSTOM: 'Día elegido por ti',
}

/** Origen del hueco; con `dayOnly` (hueco sin hora) el texto habla del día, no de la hora. */
export function slotSourceText(source: string | null, dayOnly = false): string | null {
  if (!source) return null
  return (dayOnly ? DAY_ONLY_SOURCE_LABELS : SLOT_SOURCE_LABELS)[source] ?? null
}

/** Resumen de los trabajos: «Cambio de aceite, Frenos · 1 h 30 min» (sin total si falta algún tiempo). */
export function jobsSummary(jobs: ReadonlyArray<JobView>, formatMinutes: (minutes: number) => string): string {
  if (jobs.length === 0) return 'Sin trabajos'
  const names = jobs.map((job) => job.name).join(', ')
  const total = jobs.reduce<number | null>((sum, job) => (sum === null || job.estimatedMinutes === null ? null : sum + job.estimatedMinutes), 0)
  if (total === null) return names
  const defaults = jobs.filter(isDefaultTime).length
  const note = defaults === 0 ? '' : defaults === jobs.length ? ' · por defecto' : ' · con tiempo por defecto'
  return `${names} · ${formatMinutes(total)}${note}`
}

// ---------------------------------------------------------------- cambio de estado

export type StatusChange = 'CANCELLED' | 'NO_SHOW' | 'SCHEDULED'

export const STATUS_CHANGES: ReadonlyArray<{ id: StatusChange; label: string }> = [
  { id: 'CANCELLED', label: 'Anular la cita' },
  { id: 'NO_SHOW', label: 'No se presentó' },
  { id: 'SCHEDULED', label: 'Reactivar la cita' },
]

/** Estado que se pondrá a la cita (`resolved.newStatus`), o `null` si no consta. */
export function readNewStatus(action: WithResolved): StatusChange | null {
  const value = text(action.resolved?.newStatus)
  return value === 'CANCELLED' || value === 'NO_SHOW' || value === 'SCHEDULED' ? value : null
}

/** Anular y «no se presentó» quitan la cita de la agenda activa (reversible con reactivar). */
export function isDestructiveStatus(status: string | null): boolean {
  return status === 'CANCELLED' || status === 'NO_SHOW'
}

/** Cambiar el estado: `null` si ya es ese. */
export function newStatusPatch(action: WithResolved, status: StatusChange): ResolvedPatch | null {
  return readNewStatus(action) === status ? null : { newStatus: status }
}

/** Frase explícita de lo que se va a hacer: «Anular la cita de la 1234 BCD · jueves 10:00». */
export function statusSentence(action: WithResolved, timeZone: string | null | undefined): string | null {
  const status = readNewStatus(action)
  const appointment = readAppointment(action)
  if (!status || !appointment) return null
  const verb =
    status === 'CANCELLED' ? 'Anular la cita' : status === 'NO_SHOW' ? 'Marcar como «no se presentó» la cita' : 'Reactivar la cita'
  const who = appointment.plate ? ` de la ${appointment.plate}` : ''
  const when = appointment.startAt || !appointment.scheduledDate ? formatZonedWhen(appointment.startAt, timeZone) : formatDayOnly(appointment.scheduledDate)
  return `${verb}${who} · ${when}`
}
