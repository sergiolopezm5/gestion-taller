const pad = (n: number) => String(n).padStart(2, '0')

function startOfDay(date: Date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

export function dayDiff(target: Date, now = new Date()) {
  return Math.round((startOfDay(target).getTime() - startOfDay(now).getTime()) / 86_400_000)
}

export function formatClock(value: Date | string) {
  const date = typeof value === 'string' ? new Date(value) : value
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** "Hoy 18:00", "Mañana 09:30", "Ayer 17:00" o "vie 14 nov · 18:00". */
export function formatRelativeDateTime(value: string | Date | null | undefined, now = new Date()) {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  const diff = dayDiff(date, now)
  const clock = formatClock(date)
  if (diff === 0) return `Hoy ${clock}`
  if (diff === 1) return `Mañana ${clock}`
  if (diff === -1) return `Ayer ${clock}`
  const day = date.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
  return `${day} · ${clock}`
}

/** Plazo en corto para un botón estrecho: "18:00" si es hoy; si no, "12 dic". */
export function formatShortDeadline(value: string | Date, now = new Date()) {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  if (dayDiff(date, now) === 0) return formatClock(date)
  return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '')
}

/** "Hoy", "Mañana", "jue 13 nov". */
export function formatRelativeDay(value: string | Date, now = new Date()) {
  const date = typeof value === 'string' ? new Date(value) : value
  const diff = dayDiff(date, now)
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Mañana'
  if (diff === -1) return 'Ayer'
  return date.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
}

/** Fecha local de una cadena `AAAA-MM-DD` (nunca UTC: `new Date('AAAA-MM-DD')` sería UTC). */
export function parseLocalDate(day: string) {
  return new Date(`${day.slice(0, 10)}T00:00`)
}

/** Cita o visita de solo día (sin hora). Nunca se deduce de `startAt`. */
export function isDayOnly(value: { timing?: string | null } | null | undefined) {
  return value?.timing === 'DAY_ONLY'
}

/** "Hoy · sin hora", "jue 13 nov · sin hora". */
export function formatDayOnly(day: string, now = new Date()) {
  return `${formatRelativeDay(parseLocalDate(day), now)} · sin hora`
}

/** Cuándo es una visita: "jue 13 nov · 10:00–12:00", "jue 13 nov · sin hora" o "Sin fecha". */
export function formatSlotWhen(slot: {
  startAt?: string | null
  endAt?: string | null
  scheduledDate?: string | null
  timing?: string | null
}) {
  if (isDayOnly(slot) && slot.scheduledDate) return formatDayOnly(slot.scheduledDate)
  if (!slot.startAt) return 'Sin fecha'
  const range = slot.endAt ? `${formatClock(slot.startAt)}–${formatClock(slot.endAt)}` : formatClock(slot.startAt)
  return `${formatRelativeDay(slot.startAt)} · ${range}`
}

/** "30 min", "1 h", "1 h 40". */
export function formatDurationShort(minutes: number | null | undefined) {
  const total = Math.max(0, Math.round(minutes ?? 0))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  if (m === 0) return `${h} h`
  return `${h} h ${pad(m)}`
}

/** "en 2 h 18" / "hace 25 min". */
export function formatCountdown(target: string | Date, now = new Date()) {
  const date = typeof target === 'string' ? new Date(target) : target
  const minutes = Math.round((date.getTime() - now.getTime()) / 60_000)
  if (minutes >= 0) return `en ${formatDurationShort(minutes)}`
  return `hace ${formatDurationShort(-minutes)}`
}

/** Valor para <input type="datetime-local"> en hora local. */
export function toDateTimeLocalValue(value: string | Date | null | undefined) {
  if (!value) return ''
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function fromDateTimeLocalValue(value: string) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** YYYY-MM-DD en hora local. */
export function toDateOnly(value: Date = new Date()) {
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

export function addDays(date: Date, days: number) {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

/** Días completos transcurridos desde la fecha. */
export function daysSince(value: string | Date | null | undefined, now = new Date()) {
  if (!value) return 0
  const date = typeof value === 'string' ? new Date(value) : value
  return Math.max(0, -dayDiff(date, now))
}

export type DeadlineTone = 'ok' | 'soon' | 'late'

/** Semáforo de una fecha límite: tarde, en menos de 2 h o con margen. */
export function deadlineTone(target: string | Date | null | undefined, now = new Date()): DeadlineTone | null {
  if (!target) return null
  const date = typeof target === 'string' ? new Date(target) : target
  const minutes = (date.getTime() - now.getTime()) / 60_000
  if (minutes < 0) return 'late'
  if (minutes <= 120) return 'soon'
  return 'ok'
}

/** Lunes de la semana de la fecha (a las 00:00 locales). */
export function startOfWeek(date: Date) {
  const d = startOfDay(date)
  const day = d.getDay()
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day))
  return d
}

/** "16 – 22 nov", "30 nov – 6 dic" o "29 dic 2026 – 4 ene 2027" (el año solo si no es el actual). */
export function formatWeekRange(date: Date, now = new Date()) {
  const monday = startOfWeek(date)
  const sunday = addDays(monday, 6)
  const month = (value: Date) => value.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')
  const showYear = monday.getFullYear() !== now.getFullYear() || sunday.getFullYear() !== now.getFullYear()
  const year = (value: Date) => (showYear ? ` ${value.getFullYear()}` : '')
  if (monday.getMonth() === sunday.getMonth() && monday.getFullYear() === sunday.getFullYear()) {
    return `${monday.getDate()} – ${sunday.getDate()} ${month(sunday)}${year(sunday)}`
  }
  const startYear = monday.getFullYear() !== sunday.getFullYear() ? year(monday) : ''
  return `${monday.getDate()} ${month(monday)}${startYear} – ${sunday.getDate()} ${month(sunday)}${year(sunday)}`
}
