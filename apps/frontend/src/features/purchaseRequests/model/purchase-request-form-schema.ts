import { z } from 'zod'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import { requiredQuantity } from '@/features/purchaseOrders/model/line-fields'
import type { PurchaseRequest } from '@/features/purchaseRequests/model/types'
import '@/shared/forms/zod-es'

/** Campos de una línea que el servidor valida y el formulario sabe pintar. */
const LINE_FIELDS = ['description', 'estimatedReference', 'quantity', 'notes'] as const

const lineSchema = z.object({
  /** Id de la línea guardada (se manda al actualizar); vacío en las nuevas. */
  lineId: z.string(),
  materialId: z.string(),
  description: z.string().trim().min(1, 'Obligatorio').max(L.lineName),
  estimatedReference: z.string().max(L.reference),
  quantity: requiredQuantity(),
  notes: z.string().max(L.notes),
})

export const purchaseRequestFormSchema = z.object({
  workOrderId: z.string(),
  vehicleId: z.string(),
  notes: z.string().max(L.notes),
  lines: z.array(lineSchema).min(1, 'Añade al menos un material'),
})

export type PurchaseRequestFormValues = z.infer<typeof purchaseRequestFormSchema>
export type PurchaseRequestLineValues = PurchaseRequestFormValues['lines'][number]

export function emptyPurchaseRequestLine(): PurchaseRequestLineValues {
  return { lineId: '', materialId: '', description: '', estimatedReference: '', quantity: '1', notes: '' }
}

export function purchaseRequestFormDefaults(opts: {
  request?: PurchaseRequest | null
  initialWorkOrderId?: string | null
  initialVehicleId?: string | null
}): PurchaseRequestFormValues {
  const { request, initialWorkOrderId, initialVehicleId } = opts
  if (request) {
    return {
      workOrderId: request.workOrderId ?? '',
      vehicleId: request.vehicleId ?? '',
      notes: request.notes ?? '',
      lines: request.lines.map((line) => ({
        lineId: line.id,
        materialId: line.materialId ?? '',
        description: line.description,
        estimatedReference: line.estimatedReference ?? '',
        quantity: String(line.quantity),
        notes: line.notes ?? '',
      })),
    }
  }
  return { workOrderId: initialWorkOrderId ?? '', vehicleId: initialVehicleId ?? '', notes: '', lines: [] }
}

/** Cuerpo del POST/PATCH. Al crear la solicitud nace como «Solicitada». */
export function purchaseRequestPayload(values: PurchaseRequestFormValues, isNew: boolean) {
  return {
    workOrderId: values.workOrderId || undefined,
    vehicleId: values.vehicleId || undefined,
    notes: values.notes.trim() || undefined,
    ...(isNew ? { status: 'REQUESTED' } : {}),
    lines: values.lines.map((line) => ({
      ...(line.lineId ? { id: line.lineId } : {}),
      description: line.description.trim(),
      estimatedReference: line.estimatedReference.trim() || undefined,
      materialId: line.materialId || undefined,
      quantity: line.quantity.trim(),
      notes: line.notes.trim() || undefined,
    })),
  }
}

const LINE_PATH = new RegExp(`^lines\\.\\d+\\.(${LINE_FIELDS.join('|')})$`)

/**
 * Rutas del DTO → formulario. Las líneas mantienen su índice; los campos de línea que el servidor
 * valida se mandan a su celda aunque aún no esté montada (móvil). Lo demás (`lines.i.vehicleId`…)
 * no está en el formulario: `undefined` y acaba en el banner.
 */
export function mapPurchaseRequestServerPath(path: string): string | undefined {
  return LINE_PATH.test(path) ? path : undefined
}
