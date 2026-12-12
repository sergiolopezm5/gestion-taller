import { z } from 'zod'
import { intString } from '@/shared/forms/number-fields'
import '@/shared/forms/zod-es'

/** Tiempos rápidos del diálogo, en minutos. */
export const RESERVE_TIME_QUICK_MINUTES = [30, 60, 120, 180, 240] as const

/** Límites (solo del cliente: no hay DTO) del tiempo a reservar, en minutos. */
export const RESERVE_TIME_LIMITS = { minMinutes: 5, maxMinutes: 24 * 60 } as const

export const CUSTOM_CHOICE = 'custom'

/** `choice`: minutos del botón rápido (como texto) o `custom` para escribir horas y minutos. */
export const reserveTimeFormSchema = z
  .object({
    choice: z.string(),
    hours: intString({ min: 0, max: 24 }),
    mins: intString({ min: 0, max: 59 }),
  })
  .superRefine((values, ctx) => {
    if (values.choice !== CUSTOM_CHOICE) return
    const total = reserveMinutes(values)
    if (total < RESERVE_TIME_LIMITS.minMinutes) {
      ctx.addIssue({ code: 'custom', path: ['mins'], message: `Reserva al menos ${RESERVE_TIME_LIMITS.minMinutes} minutos` })
    } else if (total > RESERVE_TIME_LIMITS.maxMinutes) {
      ctx.addIssue({ code: 'custom', path: ['hours'], message: 'Reserva como máximo 24 horas' })
    }
  })

export type ReserveTimeFormValues = z.infer<typeof reserveTimeFormSchema>

export const reserveTimeDefaults: ReserveTimeFormValues = { choice: '60', hours: '1', mins: '0' }

/** Minutos elegidos (0 si el valor no es un número). */
export function reserveMinutes(values: ReserveTimeFormValues) {
  if (values.choice !== CUSTOM_CHOICE) return Number(values.choice) || 0
  return (Number(values.hours) || 0) * 60 + (Number(values.mins) || 0)
}
