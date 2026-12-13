import { z } from 'zod'
import { normalizeWeeklySchedule } from '@/features/planning/lib/weekly-schedule'
import { addWeeklyScheduleIssues } from '@/features/planning/model/weekly-schedule-schema'
import type { WeeklySchedule } from '@/features/planning/model/types'
import { SETTINGS_LIMITS as L } from '@/features/settings/model/limits'
import type { TenantSettings, UpdatePlanningSettingsDto } from '@/features/settings/model/types'
import { intString } from '@/shared/forms/number-fields'
import '@/shared/forms/zod-es'

const PARALLEL_CAPACITY = { min: 1, max: 50 }

/**
 * Esquema de «Planificación y capacidad»: mismas reglas que `UpdateTenantSettingsDto` (precisión
 * 5–60, días de tablero 0–60, trabajos a la vez 1–50) más las del horario semanal compartido
 * (hora de fin posterior a la de inicio, sin solapes).
 */
export const agendaSettingsFormSchema = z
  .object({
    agendaMode: z.enum(['CAPACITY', 'MECHANICS', 'BAYS', 'MIXED']),
    weeklySchedule: z.record(z.string(), z.array(z.object({ start: z.string(), end: z.string() }))),
    parallelCapacity: z.string(),
    slotMinutes: z.number().int().min(5).max(60),
    autoPlanEnabled: z.boolean(),
    breakPolicy: z.enum(['MOVE_TO_NEXT_SPAN', 'SPLIT_ACROSS_BREAK']),
    boardHideClosedAfterDays: z.number().int().min(0).max(60),
    timeZone: z.string().min(1, 'Obligatorio').max(L.timeZone),
  })
  .superRefine((values, ctx) => {
    addWeeklyScheduleIssues(ctx, values.weeklySchedule)
    // Solo cuenta en el modo de capacidad global: en los demás el campo ni se ve.
    if (values.agendaMode === 'CAPACITY') {
      const result = intString({ ...PARALLEL_CAPACITY, required: true }).safeParse(values.parallelCapacity)
      for (const issue of result.error?.issues ?? []) {
        ctx.addIssue({ code: 'custom', path: ['parallelCapacity'], message: issue.message })
      }
    }
  })

export type AgendaSettingsFormValues = z.infer<typeof agendaSettingsFormSchema>

export function agendaSettingsFormValues(settings: TenantSettings): AgendaSettingsFormValues {
  const fallback: WeeklySchedule = Object.fromEntries(
    ['1', '2', '3', '4', '5', '6', '7'].map((key) => [
      key,
      Number(key) <= 5 ? [{ start: settings.workdayStartTime, end: settings.workdayEndTime }] : [],
    ]),
  )
  return {
    agendaMode: settings.agendaMode,
    weeklySchedule: normalizeWeeklySchedule(settings.weeklySchedule, fallback),
    parallelCapacity: String(settings.parallelCapacity ?? 2),
    slotMinutes: settings.slotMinutes,
    autoPlanEnabled: settings.autoPlanEnabled ?? true,
    breakPolicy: settings.breakPolicy ?? 'MOVE_TO_NEXT_SPAN',
    boardHideClosedAfterDays: settings.boardHideClosedAfterDays ?? 3,
    timeZone: settings.timeZone ?? 'Europe/Madrid',
  }
}

export function agendaSettingsPayload(values: AgendaSettingsFormValues): UpdatePlanningSettingsDto {
  const parallel = Number(values.parallelCapacity)
  return {
    ...values,
    parallelCapacity: Number.isInteger(parallel) && parallel >= PARALLEL_CAPACITY.min ? parallel : 2,
  }
}
