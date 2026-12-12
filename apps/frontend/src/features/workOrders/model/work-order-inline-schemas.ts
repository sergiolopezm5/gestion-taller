import { z } from 'zod'
import { WORK_ORDER_LIMITS as L } from '@/features/workOrders/model/limits'
import { intString } from '@/shared/forms/number-fields'
import '@/shared/forms/zod-es'

/** Título de la OT (edición en línea). Mismo límite que `UpdateWorkOrderDto.title`. */
export const workOrderTitleSchema = z.object({
  title: z.string().max(L.title),
})
export type WorkOrderTitleValues = z.infer<typeof workOrderTitleSchema>

/** Datos de la OT que el panel de información guarda campo a campo (km, combustible y notas). */
export const workOrderInfoSchema = z.object({
  km: intString({ min: 0 }),
  fuelLevel: z.number().nullable(),
  notes: z.string().max(L.notes),
})
export type WorkOrderInfoValues = z.infer<typeof workOrderInfoSchema>

/** Firma de consentimiento de una OT ya creada: el firmante es opcional. */
export const workOrderConsentSchema = z.object({
  signerName: z.string().max(L.consentSignerName),
  signatureImageDataUrl: z.string().nullable(),
})
export type WorkOrderConsentValues = z.infer<typeof workOrderConsentSchema>
