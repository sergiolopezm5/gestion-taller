import { z } from 'zod'
import { valueToInput } from '@/features/inventory/lib/ui'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import type { SupplierRectificationInvoice } from '@/features/supplierRectificationInvoices/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import '@/shared/forms/zod-es'

/**
 * Esquema del editor de rectificativa de proveedor: mismas reglas que
 * `CreateSupplierRectificationInvoiceDto`. Cada línea pide descripción y cantidad; el coste es opcional.
 */
export const supplierRectificationFormSchema = z.object({
  supplierId: z.string().min(1, 'Selecciona un proveedor'),
  supplierInvoiceId: z.string().min(1, 'Selecciona una factura'),
  supplierReturnId: z.string(),
  supplierRectificationNumber: z.string().max(L.documentNumber),
  type: z.enum(['TOTAL', 'PARTIAL']),
  invoiceDate: z.string().min(1, 'Obligatorio'),
  notes: z.string().max(L.notes),
  lines: z
    .array(
      z.object({
        nameSnapshot: z.string().trim().min(1, 'Obligatorio').max(L.lineName),
        quantity: decimalString({ min: 0 }).refine((value) => value.trim() !== '', 'Obligatorio'),
        unitCost: decimalString({ min: 0 }),
      }),
    )
    .min(1, 'Añade al menos una línea'),
})

export type SupplierRectificationFormValues = z.infer<typeof supplierRectificationFormSchema>
export type SupplierRectificationLineValues = SupplierRectificationFormValues['lines'][number]

export function emptyRectificationLine(): SupplierRectificationLineValues {
  return { nameSnapshot: '', quantity: '1', unitCost: '' }
}

export function supplierRectificationDefaults(item?: SupplierRectificationInvoice | null): SupplierRectificationFormValues {
  if (!item) {
    return {
      supplierId: '',
      supplierInvoiceId: '',
      supplierReturnId: '',
      supplierRectificationNumber: '',
      type: 'PARTIAL',
      invoiceDate: new Date().toISOString().slice(0, 10),
      notes: '',
      lines: [emptyRectificationLine()],
    }
  }
  return {
    supplierId: item.supplierId,
    supplierInvoiceId: item.supplierInvoiceId,
    supplierReturnId: item.supplierReturnId ?? '',
    supplierRectificationNumber: item.supplierRectificationNumber ?? '',
    type: item.type,
    invoiceDate: item.invoiceDate.slice(0, 10),
    notes: item.notes ?? '',
    lines:
      item.lines.length > 0
        ? item.lines.map((line) => ({
            nameSnapshot: line.nameSnapshot,
            quantity: valueToInput(line.quantity),
            unitCost: valueToInput(line.unitCost),
          }))
        : [emptyRectificationLine()],
  }
}

export function buildSupplierRectificationPayload(values: SupplierRectificationFormValues) {
  return {
    supplierId: values.supplierId,
    supplierInvoiceId: values.supplierInvoiceId,
    supplierReturnId: values.supplierReturnId || undefined,
    supplierRectificationNumber: values.supplierRectificationNumber || undefined,
    type: values.type,
    invoiceDate: values.invoiceDate,
    notes: values.notes || undefined,
    lines: values.lines.map((line) => ({
      quantity: line.quantity,
      unitCost: line.unitCost || undefined,
      nameSnapshot: line.nameSnapshot,
    })),
  }
}
