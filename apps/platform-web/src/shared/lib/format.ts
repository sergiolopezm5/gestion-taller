const dateTimeFormatter = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  return dateTimeFormatter.format(date)
}

const relativeFormatter = new Intl.RelativeTimeFormat('es-ES', { numeric: 'auto' })
const RELATIVE_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['second', 60],
  ['minute', 60],
  ['hour', 24],
  ['day', 30],
  ['month', 12],
  ['year', Number.POSITIVE_INFINITY],
]

/** "hace 5 minutos", "hace 2 días". Sin fecha válida, "—". */
export function formatRelative(value: string | Date | null | undefined, now = Date.now()): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  let amount = (date.getTime() - now) / 1000
  for (const [unit, size] of RELATIVE_STEPS) {
    if (Math.abs(amount) < size) return relativeFormatter.format(Math.round(amount), unit)
    amount /= size
  }
  return '—'
}

const numberFormatter = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })

/** Megabytes legibles: "850 MB", "12,5 GB". */
export function formatMegabytes(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  if (value >= 1024 * 1024) return `${numberFormatter.format(value / (1024 * 1024))} TB`
  if (value >= 1024) return `${numberFormatter.format(value / 1024)} GB`
  return `${numberFormatter.format(value)} MB`
}
