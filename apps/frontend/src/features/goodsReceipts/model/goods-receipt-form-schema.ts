import { z } from 'zod'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import { requiredAmount, requiredQuantity } from '@/features/purchaseOrders/model/line-fields'
import type { PurchaseOrder } from '@/features/purchaseOrders/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import '@/shared/forms/zod-es'

/** Campos de una línea de albarán que el formulario sabe pintar (celdas de la tabla). */
export const GOODS_RECEIPT_LINE_FIELDS = [
  'oemReferenceSnapshot',
  'nameSnapshot',
  'supplierReferenceSnapshot',
  'quantity',
  'unitCost',
  'supplierDiscountPercent',
  'supplierTaxPercent',
] as const
export type GoodsReceiptLineField = (typeof GOODS_RECEIPT_LINE_FIELDS)[number]

const lineSchema = z.object({
  materialId: z.string(),
  purchaseOrderLineId: z.string(),
  purchaseRequestLineId: z.string(),
  oemReferenceSnapshot: z.string().max(L.reference),
  quantity: requiredQuantity(),
  unitCost: requiredAmount(),
  supplierDiscountPercent: decimalString({ min: 0 }),
  supplierTaxPercent: decimalString({ min: 0 }),
  supplierReferenceSnapshot: z.string().max(L.reference),
  nameSnapshot: z.string().trim().min(1, 'Obligatorio').max(L.lineName),
  isUnexpected: z.boolean(),
})

export const goodsReceiptFormSchema = z
  .object({
    supplierId: z.string(),
    purchaseOrderId: z.string(),
    supplierDeliveryNoteNumber: z.string().max(L.documentNumber),
    receivedAt: z.string().min(1, 'Obligatorio'),
    lines: z.array(lineSchema).min(1, 'Añade al menos un material'),
  })
  .superRefine((values, ctx) => {
    if (!values.supplierId && !values.purchaseOrderId) {
      ctx.addIssue({ code: 'custom', path: ['supplierId'], message: 'Selecciona un proveedor o un pedido' })
    }
  })

export type GoodsReceiptFormValues = z.infer<typeof goodsReceiptFormSchema>
export type GoodsReceiptLineValues = GoodsReceiptFormValues['lines'][number]

export function emptyGoodsReceiptLine(isUnexpected = false): GoodsReceiptLineValues {
  return {
    materialId: '',
    purchaseOrderLineId: '',
    purchaseRequestLineId: '',
    oemReferenceSnapshot: '',
    quantity: '1',
    unitCost: '',
    supplierDiscountPercent: '',
    supplierTaxPercent: '',
    supplierReferenceSnapshot: '',
    nameSnapshot: '',
    isUnexpected,
  }
}

const textOf = (value: string | number | null | undefined) => (value === null || value === undefined ? '' : String(value))

const today = () => new Date().toISOString().slice(0, 10)

export function goodsReceiptFormDefaults(opts: {
  receipt?: GoodsReceipt | null
  initialPurchaseOrderId?: string | null
}): GoodsReceiptFormValues {
  const { receipt, initialPurchaseOrderId } = opts
  if (receipt) {
    return {
      supplierId: receipt.supplierId ?? '',
      purchaseOrderId: receipt.purchaseOrderId ?? '',
      supplierDeliveryNoteNumber: receipt.supplierDeliveryNoteNumber ?? receipt.receiptNumber ?? '',
      receivedAt: receipt.receivedAt.slice(0, 10),
      lines:
        receipt.lines.length > 0
          ? receipt.lines.map((line) => ({
              materialId: line.materialId ?? '',
              purchaseOrderLineId: line.purchaseOrderLineId ?? '',
              purchaseRequestLineId: line.purchaseRequestLineId ?? '',
              oemReferenceSnapshot: line.oemReferenceSnapshot ?? '',
              quantity: textOf(line.quantity),
              unitCost: textOf(line.unitCost),
              supplierDiscountPercent: textOf(line.supplierDiscountPercent),
              supplierTaxPercent: textOf(line.supplierTaxPercent),
              supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
              nameSnapshot: line.nameSnapshot,
              isUnexpected: Boolean(line.isUnexpected),
            }))
          : [emptyGoodsReceiptLine()],
    }
  }
  return {
    supplierId: '',
    purchaseOrderId: initialPurchaseOrderId ?? '',
    supplierDeliveryNoteNumber: '',
    receivedAt: today(),
    lines: [emptyGoodsReceiptLine()],
  }
}

/** Líneas del albarán a partir de lo que falta por recibir de un pedido. */
export function receiptLinesFromOrder(order: PurchaseOrder): GoodsReceiptLineValues[] {
  return order.lines.map((line) => {
    const quantity = Number(line.quantity)
    const remaining = Math.max(quantity - Number(line.receivedQuantity ?? 0), 0)
    return {
      materialId: line.materialId ?? '',
      purchaseOrderLineId: line.id,
      purchaseRequestLineId: line.purchaseRequestLineId ?? '',
      oemReferenceSnapshot: line.estimatedReferenceSnapshot ?? line.oemReferenceSnapshot ?? '',
      quantity: textOf(remaining > 0 ? remaining : quantity),
      unitCost: textOf(line.unitCost),
      supplierDiscountPercent: textOf(line.supplierDiscountPercent),
      supplierTaxPercent: textOf(line.supplierTaxPercent),
      supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
      nameSnapshot: line.nameSnapshot,
      isUnexpected: false,
    }
  })
}

export function goodsReceiptLinesPayload(lines: GoodsReceiptLineValues[]) {
  return lines.map((line) => ({
    purchaseOrderLineId: line.purchaseOrderLineId || undefined,
    purchaseRequestLineId: line.purchaseRequestLineId || undefined,
    materialId: line.materialId || undefined,
    quantity: line.quantity.trim(),
    unitCost: line.unitCost.trim(),
    supplierDiscountPercent: line.supplierDiscountPercent.trim() || undefined,
    supplierTaxPercent: line.supplierTaxPercent.trim() || undefined,
    supplierReferenceSnapshot: line.supplierReferenceSnapshot || undefined,
    oemReferenceSnapshot: line.oemReferenceSnapshot || undefined,
    nameSnapshot: line.nameSnapshot.trim(),
    isUnexpected: line.isUnexpected || !line.purchaseOrderLineId,
  }))
}

/** Cuerpo del POST: todo lo que el usuario rellenó. */
export function goodsReceiptCreatePayload(values: GoodsReceiptFormValues) {
  return {
    supplierId: values.supplierId || undefined,
    purchaseOrderId: values.purchaseOrderId || undefined,
    supplierDeliveryNoteNumber: values.supplierDeliveryNoteNumber || undefined,
    receivedAt: values.receivedAt,
    lines: goodsReceiptLinesPayload(values.lines),
  }
}

/**
 * Cuerpo del PATCH: solo lo que cambió respecto al albarán guardado (`source`). Vacío si no cambió
 * nada; las líneas solo van si se tocaron (`linesChanged`).
 */
export function goodsReceiptUpdatePayload(values: GoodsReceiptFormValues, source: GoodsReceipt, linesChanged: boolean) {
  const payload: Record<string, unknown> = {}
  if (values.supplierId !== (source.supplierId ?? '')) payload.supplierId = values.supplierId
  if (values.purchaseOrderId !== (source.purchaseOrderId ?? '')) payload.purchaseOrderId = values.purchaseOrderId
  if (values.supplierDeliveryNoteNumber !== (source.supplierDeliveryNoteNumber ?? source.receiptNumber ?? '')) {
    payload.supplierDeliveryNoteNumber = values.supplierDeliveryNoteNumber
  }
  if (values.receivedAt !== source.receivedAt.slice(0, 10)) payload.receivedAt = values.receivedAt
  if (linesChanged) payload.lines = goodsReceiptLinesPayload(values.lines)
  return payload
}

const LINE_PATH = new RegExp(`^lines\\.\\d+\\.(${GOODS_RECEIPT_LINE_FIELDS.join('|')})$`)

/**
 * Rutas del DTO → formulario. Los campos de línea que la tabla pinta van a su celda; lo que no
 * está en el formulario (`receiptNumber`, `lines.i.materialName`…) devuelve `undefined` y acaba en
 * el banner.
 */
export function mapGoodsReceiptServerPath(path: string): string | undefined {
  return LINE_PATH.test(path) ? path : undefined
}
