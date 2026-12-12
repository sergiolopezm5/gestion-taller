import { z } from 'zod'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import { requiredQuantity } from '@/features/purchaseOrders/model/line-fields'
import type { PurchaseOrder, PurchaseOrderStatus } from '@/features/purchaseOrders/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import '@/shared/forms/zod-es'

export const PURCHASE_ORDER_STATUS_LABELS: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'Borrador',
  CONFIRMED: 'Confirmado',
  PARTIALLY_RECEIVED: 'Recibido parcialmente',
  RECEIVED: 'Recibido',
  CANCELLED: 'Cancelado',
}

/** Campos de una línea de pedido que el formulario sabe pintar (celdas de la tabla). */
export const PURCHASE_ORDER_LINE_FIELDS = [
  'estimatedReferenceSnapshot',
  'nameSnapshot',
  'supplierReferenceSnapshot',
  'quantity',
  'unitCost',
  'supplierDiscountPercent',
  'supplierTaxPercent',
] as const
export type PurchaseOrderLineField = (typeof PURCHASE_ORDER_LINE_FIELDS)[number]

const lineSchema = z.object({
  materialId: z.string(),
  estimatedReferenceSnapshot: z.string().max(L.reference),
  quantity: requiredQuantity(),
  unitCost: decimalString({ min: 0 }),
  supplierDiscountPercent: decimalString({ min: 0 }),
  supplierTaxPercent: decimalString({ min: 0 }),
  supplierReferenceSnapshot: z.string().max(L.reference),
  nameSnapshot: z.string().trim().min(1, 'Obligatorio').max(L.lineName),
})

export const purchaseOrderFormSchema = z
  .object({
    supplierId: z.string(),
    supplierOrderNumber: z.string().max(L.documentNumber),
    status: z.enum(['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED']),
    orderedAt: z.string().min(1, 'Obligatorio'),
    notes: z.string().max(L.notes),
    lines: z.array(lineSchema).min(1, 'Añade al menos un material'),
  })
  .superRefine((values, ctx) => {
    if (values.status === 'CONFIRMED' && !values.supplierId) {
      ctx.addIssue({ code: 'custom', path: ['supplierId'], message: 'Selecciona un proveedor para confirmar el pedido' })
    }
  })

export type PurchaseOrderFormValues = z.infer<typeof purchaseOrderFormSchema>
export type PurchaseOrderLineValues = PurchaseOrderFormValues['lines'][number]

export function emptyPurchaseOrderLine(materialId = ''): PurchaseOrderLineValues {
  return {
    materialId,
    estimatedReferenceSnapshot: '',
    quantity: '1',
    unitCost: '',
    supplierDiscountPercent: '',
    supplierTaxPercent: '',
    supplierReferenceSnapshot: '',
    nameSnapshot: '',
  }
}

const textOf = (value: string | number | null | undefined) => (value === null || value === undefined ? '' : String(value))

export function purchaseOrderFormDefaults(opts: {
  order?: PurchaseOrder | null
  initialMaterialId?: string | null
}): PurchaseOrderFormValues {
  const { order, initialMaterialId } = opts
  if (order) {
    return {
      supplierId: order.supplierId ?? '',
      supplierOrderNumber: order.supplierOrderNumber ?? '',
      status: order.status,
      orderedAt: order.orderedAt.slice(0, 10),
      notes: order.notes ?? '',
      lines:
        order.lines.length > 0
          ? order.lines.map((line) => ({
              materialId: line.materialId ?? '',
              estimatedReferenceSnapshot: line.estimatedReferenceSnapshot ?? line.oemReferenceSnapshot ?? '',
              quantity: textOf(line.quantity),
              unitCost: textOf(line.unitCost),
              supplierDiscountPercent: textOf(line.supplierDiscountPercent),
              supplierTaxPercent: textOf(line.supplierTaxPercent),
              supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
              nameSnapshot: line.nameSnapshot,
            }))
          : [emptyPurchaseOrderLine()],
    }
  }
  return {
    supplierId: '',
    supplierOrderNumber: '',
    status: 'DRAFT',
    orderedAt: new Date().toISOString().slice(0, 10),
    notes: '',
    lines: [emptyPurchaseOrderLine(initialMaterialId ?? '')],
  }
}

/** Cuerpo del POST/PATCH. En el PATCH las líneas solo van si cambiaron (`includeLines`). */
export function purchaseOrderPayload(values: PurchaseOrderFormValues, includeLines: boolean) {
  const lines = values.lines.map((line) => ({
    materialId: line.materialId || undefined,
    quantity: line.quantity.trim(),
    unitCost: line.unitCost.trim() || undefined,
    supplierDiscountPercent: line.supplierDiscountPercent.trim() || undefined,
    supplierTaxPercent: line.supplierTaxPercent.trim() || undefined,
    supplierReferenceSnapshot: line.supplierReferenceSnapshot || undefined,
    estimatedReferenceSnapshot: line.estimatedReferenceSnapshot || undefined,
    nameSnapshot: line.nameSnapshot.trim(),
  }))
  return {
    supplierId: values.supplierId || undefined,
    supplierOrderNumber: values.supplierOrderNumber || undefined,
    status: values.status,
    confirm: values.status === 'CONFIRMED',
    notes: values.notes || undefined,
    orderedAt: values.orderedAt,
    lines: includeLines ? lines : undefined,
  }
}

const LINE_PATH = new RegExp(`^lines\\.\\d+\\.(${PURCHASE_ORDER_LINE_FIELDS.join('|')})$`)

/**
 * Rutas del DTO → formulario. Los campos de línea que la tabla pinta van a su celda (las celdas no
 * son campos registrados); lo que no está en el formulario (`lines.i.workOrderId`…) devuelve
 * `undefined` y acaba en el banner.
 */
export function mapPurchaseOrderServerPath(path: string): string | undefined {
  return LINE_PATH.test(path) ? path : undefined
}
