import { z } from 'zod'
import { TIME_ENTRY_LIMITS } from '@/features/timeEntries/model/limits'
import '@/shared/forms/zod-es'

/** Esquema de «Iniciar fichaje»: mismas reglas que `StartOwnEntryDto`. `serviceId` vacío = el principal. */
export const startTimerFormSchema = z.object({
  workOrderId: z.string().min(1, 'Selecciona una orden de trabajo'),
  serviceId: z.string(),
  notes: z.string().max(TIME_ENTRY_LIMITS.notes),
})

export type StartTimerFormValues = z.infer<typeof startTimerFormSchema>

export function startTimerDefaults(prefilledWorkOrderId?: string, prefilledServiceId?: string): StartTimerFormValues {
  return { workOrderId: prefilledWorkOrderId ?? '', serviceId: prefilledServiceId ?? '', notes: '' }
}

/**
 * Ruta del DTO → campo del formulario. `workOrderServiceId` va a su selector si se ve (la OT tiene
 * varios servicios); si no, al banner (`null`), para que no se pierda.
 */
export function mapStartTimerServerPath(path: string, hasServicePicker = true): string | null | undefined {
  if (path === 'workOrderServiceId') return hasServicePicker ? 'serviceId' : null
  return undefined
}
