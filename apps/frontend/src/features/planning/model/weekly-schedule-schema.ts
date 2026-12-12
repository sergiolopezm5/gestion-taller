import type { FieldErrors, FieldValues } from 'react-hook-form'
import type { z } from 'zod'
import { WEEKDAYS } from '@/features/planning/model/labels'
import type { WeeklySchedule } from '@/features/planning/model/types'
import '@/shared/forms/zod-es'

export type ScheduleSpanField = 'start' | 'end'

export type WeeklyScheduleIssue = {
  /** Día ISO como clave del horario ("1" = lunes). */
  day: string
  /** Índice del tramo en el orden en que se pinta (no en el ordenado por hora). */
  index: number
  field: ScheduleSpanField
  message: string
}

/**
 * Tramos incoherentes del horario semanal, con el tramo y el campo donde se pinta cada error:
 * hora vacía en su campo, fin ≤ inicio en el fin y solape en el inicio del tramo que empieza
 * dentro de otro. Mismas reglas que `validateWeeklySchedule` (`planning/lib/weekly-schedule.ts`).
 */
export function weeklyScheduleIssues(schedule: WeeklySchedule): WeeklyScheduleIssue[] {
  const issues: WeeklyScheduleIssue[] = []
  for (const day of WEEKDAYS) {
    const spans = schedule[day.key] ?? []
    let dayHasBadSpan = false
    spans.forEach((span, index) => {
      if (!span.start) issues.push({ day: day.key, index, field: 'start', message: 'Pon la hora de inicio' })
      if (!span.end) issues.push({ day: day.key, index, field: 'end', message: 'Pon la hora de fin' })
      if (!span.start || !span.end) {
        dayHasBadSpan = true
        return
      }
      if (span.end <= span.start) {
        issues.push({ day: day.key, index, field: 'end', message: 'La hora de fin debe ser posterior a la de inicio' })
        dayHasBadSpan = true
      }
    })
    if (dayHasBadSpan) continue
    const ordered = spans.map((span, index) => ({ span, index })).sort((a, b) => a.span.start.localeCompare(b.span.start))
    for (let i = 1; i < ordered.length; i += 1) {
      if (ordered[i].span.start < ordered[i - 1].span.end) {
        issues.push({ day: day.key, index: ordered[i].index, field: 'start', message: 'Se solapa con otro tramo' })
      }
    }
  }
  return issues
}

/**
 * Añade los errores del horario a un `superRefine`, bajo `basePath` (p. ej. `['weeklySchedule']`):
 * la ruta queda `weeklySchedule.<día>.<tramo>.<start|end>`.
 */
export function addWeeklyScheduleIssues(
  ctx: z.RefinementCtx,
  schedule: WeeklySchedule,
  basePath: Array<string | number> = ['weeklySchedule'],
) {
  for (const issue of weeklyScheduleIssues(schedule)) {
    ctx.addIssue({ code: 'custom', path: [...basePath, issue.day, issue.index, issue.field], message: issue.message })
  }
}

/** Clave del mapa de errores que lee `WeeklyScheduleEditor`: `"<día>.<tramo>.<start|end>"`. */
export function scheduleErrorKey(day: string, index: number, field: ScheduleSpanField) {
  return `${day}.${index}.${field}`
}

type SpanError = { start?: { message?: string }; end?: { message?: string } } | undefined

/**
 * Errores de react-hook-form bajo el horario (`errors.weeklySchedule`) en la forma que lee
 * `WeeklyScheduleEditor`.
 */
export function weeklyScheduleEditorErrors<T extends FieldValues>(scheduleErrors: FieldErrors<T>[string] | undefined) {
  const result: Record<string, string> = {}
  if (!scheduleErrors || typeof scheduleErrors !== 'object') return result
  for (const day of WEEKDAYS) {
    const spans = (scheduleErrors as Record<string, unknown>)[day.key]
    if (!spans || typeof spans !== 'object') continue
    for (const [indexKey, value] of Object.entries(spans as Record<string, SpanError>)) {
      const index = Number(indexKey)
      if (!Number.isInteger(index) || !value) continue
      for (const field of ['start', 'end'] as const) {
        const message = value[field]?.message
        if (message) result[scheduleErrorKey(day.key, index, field)] = message
      }
    }
  }
  return result
}

/**
 * Rutas de campo de todos los tramos de un día, para `trigger(...)` al salir de un tramo
 * (por campo y no `trigger('weeklySchedule.1.0')`, que en RHF 7.93 no valida bien los objetos).
 * Se valida el día entero porque un solape depende de los otros tramos.
 */
export function scheduleDayFieldPaths(schedule: WeeklySchedule, day: string, basePath = 'weeklySchedule') {
  return (schedule[day] ?? []).flatMap((_, index) => [
    `${basePath}.${day}.${index}.start`,
    `${basePath}.${day}.${index}.end`,
  ])
}
