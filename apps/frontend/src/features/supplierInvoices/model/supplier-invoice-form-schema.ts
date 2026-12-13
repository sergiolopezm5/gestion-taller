import { z } from 'zod'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { valueToInput } from '@/features/inventory/lib/ui'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import { decimalString } from '@/shared/forms/decimal-fields'
import type { ServerFieldMap } from '@/shared/forms/server-errors'
import '@/shared/forms/zod-es'

/** Decimal obligatorio (el DTO exige `quantity` y `unitCost` como texto decimal). */
export function requiredDecimal(options?: { min?: number; max?: number }) {
  return decimalString(options).refine((value) => value.trim() !== '', 'Obligatorio')
}

export const supplierInvoiceLineSchema = z.object({
  materialId: z.string(),
  goodsReceiptLineId: z.string(),
  /** Solo se enseña (columna «Albarán origen»); no se envía. */
  goodsReceiptInternalNumber: z.string(),
  oemReferenceSnapshot: z.string().max(L.reference),
  quantity: requiredDecimal({ min: 0 }),
  unitCost: requiredDecimal({ min: 0 }),
  supplierDiscountPercent: decimalString({ min: 0, max: 100 }),
  supplierTaxPercent: decimalString({ min: 0 }),
  supplierReferenceSnapshot: z.string().max(L.reference),
  nameSnapshot: z.string().trim().min(1, 'Obligatorio').max(L.lineName),
})

export type SupplierInvoiceLineValues = z.infer<typeof supplierInvoiceLineSchema>

const TOTAL_KEYS = ['totalNet', 'totalTax', 'totalGross'] as const
const manualTotal = decimalString()

/**
 * Esquema del editor de factura de proveedor: mismas reglas que `CreateSupplierInvoiceDto`.
 * Con líneas los totales se calculan y no se validan; sin líneas se piden decimales (o vacío).
 */
export const supplierInvoiceFormSchema = z
  .object({
    supplierId: z.string().min(1, 'Selecciona un proveedor'),
    goodsReceiptIds: z.array(z.string()),
    invoiceNumber: z.string().max(L.documentNumber),
    invoiceDate: z.string().min(1, 'Obligatorio'),
    notes: z.string().max(L.notes),
    applyStock: z.boolean(),
    totalNet: z.string(),
    totalTax: z.string(),
    totalGross: z.string(),
    lines: z.array(supplierInvoiceLineSchema),
  })
  .superRefine((values, ctx) => {
    if (values.lines.length > 0) return
    for (const key of TOTAL_KEYS) {
      const result = manualTotal.safeParse(values[key])
      if (result.success) continue
      for (const issue of result.error.issues) ctx.addIssue({ code: 'custom', path: [key], message: issue.message })
    }
  })

export type SupplierInvoiceFormValues = z.infer<typeof supplierInvoiceFormSchema>

export function emptyInvoiceLine(): SupplierInvoiceLineValues {
  return {
    materialId: '',
    goodsReceiptLineId: '',
    goodsReceiptInternalNumber: '',
    oemReferenceSnapshot: '',
    quantity: '1',
    unitCost: '',
    supplierDiscountPercent: '',
    supplierTaxPercent: '',
    supplierReferenceSnapshot: '',
    nameSnapshot: '',
  }
}

export function supplierInvoiceDefaults(invoice?: SupplierInvoice | null): SupplierInvoiceFormValues {
  if (!invoice) {
    return {
      supplierId: '',
      goodsReceiptIds: [],
      invoiceNumber: '',
      invoiceDate: new Date().toISOString().slice(0, 10),
      notes: '',
      applyStock: false,
      totalNet: '',
      totalTax: '',
      totalGross: '',
      lines: [],
    }
  }
  const originByReceiptLineId = new Map<string, string>()
  for (const link of invoice.receipts ?? []) {
    const internalNumber = link.goodsReceipt?.internalNumber ?? ''
    for (const receiptLine of link.goodsReceipt?.lines ?? []) originByReceiptLineId.set(receiptLine.id, internalNumber)
  }
  return {
    supplierId: invoice.supplierId,
    goodsReceiptIds: (invoice.receipts ?? []).map((link) => link.goodsReceiptId),
    invoiceNumber: invoice.invoiceNumber ?? '',
    invoiceDate: invoice.invoiceDate.slice(0, 10),
    notes: invoice.notes ?? '',
    applyStock: Boolean(invoice.receivedWithoutDeliveryNote),
    totalNet: valueToInput(invoice.totalNet),
    totalTax: valueToInput(invoice.totalTax),
    totalGross: valueToInput(invoice.totalGross),
    lines: (invoice.lines ?? []).map((line) => ({
      materialId: line.materialId ?? '',
      goodsReceiptLineId: line.goodsReceiptLineId ?? '',
      goodsReceiptInternalNumber: line.goodsReceiptLineId
        ? (originByReceiptLineId.get(line.goodsReceiptLineId) ?? '')
        : '',
      oemReferenceSnapshot: line.oemReferenceSnapshot ?? '',
      quantity: valueToInput(line.quantity),
      unitCost: valueToInput(line.unitCost),
      supplierDiscountPercent: valueToInput(line.supplierDiscountPercent),
      supplierTaxPercent: valueToInput(line.supplierTaxPercent),
      supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
      nameSnapshot: line.nameSnapshot,
    })),
  }
}

/** Copia las líneas de los albaranes marcados (en el orden de los albaranes). */
export function buildInvoiceLinesFromReceipts(
  receipts: GoodsReceipt[],
  selectedIds: string[],
): SupplierInvoiceLineValues[] {
  const selected = new Set(selectedIds)
  return receipts
    .filter((receipt) => selected.has(receipt.id))
    .flatMap((receipt) =>
      receipt.lines.map((line) => ({
        materialId: line.materialId ?? '',
        goodsReceiptLineId: line.id,
        goodsReceiptInternalNumber: receipt.internalNumber,
        oemReferenceSnapshot: line.oemReferenceSnapshot ?? '',
        quantity: valueToInput(line.quantity),
        unitCost: valueToInput(line.unitCost),
        supplierDiscountPercent: valueToInput(line.supplierDiscountPercent),
        supplierTaxPercent: valueToInput(line.supplierTaxPercent),
        supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
        nameSnapshot: line.nameSnapshot ?? '',
      })),
    )
}

function toNumber(value: string | undefined) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** Importes de una línea: unitario neto, total neto y total con impuesto. */
export function invoiceLineAmounts(line: Pick<SupplierInvoiceLineValues, 'quantity' | 'unitCost' | 'supplierDiscountPercent' | 'supplierTaxPercent'>) {
  const unitNet = toNumber(line.unitCost) * (1 - toNumber(line.supplierDiscountPercent) / 100)
  const totalNet = toNumber(line.quantity) * unitNet
  const totalTax = totalNet * (toNumber(line.supplierTaxPercent) / 100)
  return { unitNet, totalNet, totalTax, totalGross: totalNet + totalTax }
}

export function computedTotals(lines: SupplierInvoiceLineValues[]) {
  let net = 0
  let tax = 0
  let gross = 0
  for (const line of lines) {
    const amounts = invoiceLineAmounts(line)
    net += amounts.totalNet
    tax += amounts.totalTax
    gross += amounts.totalGross
  }
  return { totalNet: net.toFixed(2), totalTax: tax.toFixed(2), totalGross: gross.toFixed(2) }
}

/** `applyStock` solo tiene sentido con líneas y sin albaranes ni líneas de albarán. */
export function canApplyStockFor(values: Pick<SupplierInvoiceFormValues, 'lines' | 'goodsReceiptIds'>) {
  return (
    values.lines.length > 0 &&
    values.goodsReceiptIds.length === 0 &&
    values.lines.every((line) => !line.goodsReceiptLineId)
  )
}

/**
 * Cuerpo para crear o editar. En edición solo se envían las líneas si cambiaron respecto a las
 * originales (`linesChanged`), para no reescribirlas sin necesidad.
 */
export function buildSupplierInvoicePayload(
  values: SupplierInvoiceFormValues,
  options: { isEditing: boolean; linesChanged: boolean },
) {
  const hasLines = values.lines.length > 0
  const totals = computedTotals(values.lines)
  const mappedLines = values.lines.map((line) => ({
    goodsReceiptLineId: line.goodsReceiptLineId || undefined,
    materialId: line.materialId || undefined,
    quantity: line.quantity,
    unitCost: line.unitCost,
    supplierDiscountPercent: line.supplierDiscountPercent || undefined,
    supplierTaxPercent: line.supplierTaxPercent || undefined,
    supplierReferenceSnapshot: line.supplierReferenceSnapshot || undefined,
    oemReferenceSnapshot: line.oemReferenceSnapshot || undefined,
    nameSnapshot: line.nameSnapshot,
  }))
  const payload = {
    supplierId: values.supplierId,
    goodsReceiptIds:
      options.isEditing || values.goodsReceiptIds.length > 0 ? values.goodsReceiptIds : undefined,
    invoiceNumber: values.invoiceNumber || undefined,
    invoiceDate: values.invoiceDate,
    notes: values.notes || undefined,
    applyStock: canApplyStockFor(values) ? values.applyStock : undefined,
    totalNet: hasLines ? totals.totalNet : values.totalNet || undefined,
    totalTax: hasLines ? totals.totalTax : values.totalTax || undefined,
    totalGross: hasLines ? totals.totalGross : values.totalGross || undefined,
  }
  if (options.isEditing) return { ...payload, lines: options.linesChanged ? mappedLines : undefined }
  return { ...payload, lines: hasLines ? mappedLines : undefined }
}

/** Los errores de `goodsReceiptIds.N` van al campo de albaranes; el resto de rutas del DTO coinciden con las del formulario. */
export const mapSupplierInvoiceServerPath: ServerFieldMap = (path) =>
  path.startsWith('goodsReceiptIds.') ? 'goodsReceiptIds' : undefined
