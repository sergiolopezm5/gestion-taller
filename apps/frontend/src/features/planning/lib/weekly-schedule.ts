import { WEEKDAYS } from '@/features/planning/model/labels'
import type { ScheduleSpan, WeeklySchedule } from '@/features/planning/model/types'

export const DEFAULT_SPANS: ScheduleSpan[] = [
  { start: '08:00', end: '13:00' },
  { start: '15:00', end: '18:00' },
]

export function emptyWeeklySchedule(): WeeklySchedule {
  return Object.fromEntries(WEEKDAYS.map((day) => [day.key, [] as ScheduleSpan[]]))
}

export function normalizeWeeklySchedule(value: WeeklySchedule | null | undefined, fallback?: WeeklySchedule): WeeklySchedule {
  const base = emptyWeeklySchedule()
  const source = value ?? fallback ?? {}
  for (const day of WEEKDAYS) base[day.key] = [...(source[day.key] ?? [])]
  return base
}

function minutes(value: string) {
  const [h, m] = value.split(':').map(Number)
  return h * 60 + m
}

export function scheduleHours(spans: ScheduleSpan[]) {
  const total = spans.reduce((sum, span) => sum + Math.max(0, minutes(span.end) - minutes(span.start)), 0)
  return Math.round((total / 60) * 10) / 10
}

/** Devuelve un mensaje de error si algún día tiene tramos incoherentes. */
export function validateWeeklySchedule(schedule: WeeklySchedule): string | null {
  for (const day of WEEKDAYS) {
    const spans = [...(schedule[day.key] ?? [])].sort((a, b) => a.start.localeCompare(b.start))
    for (let i = 0; i < spans.length; i += 1) {
      if (!spans[i].start || !spans[i].end) return `${day.long}: completa las horas de cada tramo.`
      if (spans[i].end <= spans[i].start) return `${day.long}: la hora de fin debe ser posterior a la de inicio.`
      if (i > 0 && spans[i].start < spans[i - 1].end) return `${day.long}: los tramos no pueden solaparse.`
    }
  }
  return null
}

