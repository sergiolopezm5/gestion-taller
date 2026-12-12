import { z } from 'zod'
import { WORK_ORDER_SERVICE_LIMITS as L } from '@/features/workOrderServices/model/limits'
import type { WorkOrderService } from '@/features/workOrderServices/model/types'
import '@/shared/forms/zod-es'

/** Entero igual o mayor que 0, o vacío (se envía como 0). */
const nonNegativeInt = z.string().refine((value) => {
  if (value.trim() === '') return true
  const number = Number(value)
  return Number.isInteger(number) && number >= 0
}, 'Introduce un número entero igual o mayor que 0')

/** Esquema del editor de servicio de la OT (alta y edición). Mismos límites que `CreateWorkOrderServiceDto`. */
export const serviceFormSchema = z.object({
  name: z.string().trim().min(1, 'Obligatorio').max(L.name),
  description: z.string().max(L.description),
  note: z.string().max(L.note),
  status: z.enum(['DRAFT', 'IN_PROGRESS', 'DONE', 'CANCELLED']),
  tagsText: z.string(),
  position: nonNegativeInt,
  estimatedMinutes: nonNegativeInt,
})

export type ServiceFormValues = z.infer<typeof serviceFormSchema>

export function serviceFormDefaults(service: WorkOrderService | null, servicesCount: number): ServiceFormValues {
  return {
    name: service?.name ?? '',
    description: service?.description ?? '',
    note: service?.note ?? '',
    status: service?.status ?? 'DRAFT',
    tagsText: (service?.tags ?? []).join(', '),
    position: String(service?.position ?? servicesCount),
    estimatedMinutes: String(service?.estimatedMinutes ?? 0),
  }
}

/** Nota del servicio (edición en línea en la tarjeta). Mismo límite que `UpdateWorkOrderServiceDto.note`. */
export const serviceNoteSchema = z.object({
  note: z.string().max(L.note),
})

export type ServiceNoteValues = z.infer<typeof serviceNoteSchema>
