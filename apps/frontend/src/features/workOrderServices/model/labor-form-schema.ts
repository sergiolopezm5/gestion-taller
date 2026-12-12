import { z } from 'zod'
import { WORK_ORDER_SERVICE_LIMITS as L } from '@/features/workOrderServices/model/limits'
import { DEFAULT_LABOR_NAME } from '@/features/workOrderServices/lib/labor-defaults'
import type { WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import '@/shared/forms/zod-es'

/**
 * Esquema del editor de mano de obra (alta y edición). Mismos límites y reglas numéricas que
 * `CreateWorkOrderLaborDto` y `CreateWorkOrderServiceLaborDto`. `rateSnapshot` en `null` significa
 * «sin tocar»: en las altas se usa la tarifa del taller.
 */
export const laborFormSchema = z.object({
  serviceId: z.string(),
  name: z.string().max(L.laborName),
  description: z.string().max(L.laborDescription),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'DONE', 'CANCELLED']),
  mechanicId: z.string(),
  billedMinutes: z.string().refine((value) => Number(value) > 0, 'Indica horas o minutos'),
  rateSnapshot: decimalString({ min: 0 }).nullable(),
  discountPercent: decimalString({ min: 0, max: 100 }),
  tagsText: z.string(),
})

export type LaborFormValues = z.infer<typeof laborFormSchema>

export function laborFormDefaults(labor: WorkOrderServiceLabor | null, presetServiceId?: string | null): LaborFormValues {
  return {
    serviceId: labor?.serviceId ?? presetServiceId ?? '',
    name: labor ? labor.name : DEFAULT_LABOR_NAME,
    description: labor?.description ?? '',
    status: labor?.status ?? 'PENDING',
    mechanicId: labor?.mechanicId ?? '',
    billedMinutes: labor?.billedMinutes != null ? String(labor.billedMinutes) : '',
    rateSnapshot: labor ? (labor.rateSnapshot != null ? String(labor.rateSnapshot) : '') : null,
    discountPercent: labor?.discountPercent != null ? String(labor.discountPercent) : '',
    tagsText: (labor?.tags ?? []).join(', '),
  }
}

/** `tags` del DTO es una lista; en el formulario es el texto `tagsText`. */
export function mapLaborServerPath(path: string): string | undefined {
  return path === 'tags' || path.startsWith('tags.') ? 'tagsText' : undefined
}
