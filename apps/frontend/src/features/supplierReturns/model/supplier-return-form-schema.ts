import { z } from 'zod'
import { valueToInput } from '@/features/inventory/lib/ui'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import type { SupplierReturn } from '@/features/supplierReturns/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import '@/shared/forms/zod-es'

/**
 * Esquema del editor de devolución a proveedor: mismas reglas que `CreateSupplierReturnDto`.
 * Cada línea pide nombre y cantidad; coste, material y referencia son opcionales.
 */
export const supplierReturnFormSchema = z.object({
  supplierId: z.string().min(1, 'Selecciona un proveedor'),
  workOrderId: z.string(),
  vehicleId: z.string(),
  supplierReturnNumber: z.string().max(L.documentNumber),
  notes: z.string().max(L.notes),
  lines: z
    .array(
      z.object({
        materialId: z.string(),
        quantity: decimalString({ min: 0 }).refine((value) => value.trim() !== '', 'Obligatorio'),
        unitCost: decimalString({ min: 0 }),
        supplierReferenceSnapshot: z.string().max(L.reference),
        nameSnapshot: z.string().trim().min(1, 'Obligatorio').max(L.lineName),
      }),
    )
    .min(1, 'Añade al menos una línea'),
})

export type SupplierReturnFormValues = z.infer<typeof supplierReturnFormSchema>
export type SupplierReturnLineValues = SupplierReturnFormValues['lines'][number]

export function emptyReturnLine(): SupplierReturnLineValues {
  return { materialId: '', quantity: '1', unitCost: '', supplierReferenceSnapshot: '', nameSnapshot: '' }
}

export function supplierReturnDefaults(item?: SupplierReturn | null): SupplierReturnFormValues {
  if (!item) {
    return {
      supplierId: '',
      workOrderId: '',
      vehicleId: '',
      supplierReturnNumber: '',
      notes: '',
      lines: [emptyReturnLine()],
    }
  }
  return {
    supplierId: item.supplierId,
    workOrderId: item.workOrderId ?? '',
    vehicleId: item.vehicleId ?? '',
    supplierReturnNumber: item.supplierReturnNumber ?? '',
    notes: item.notes ?? '',
    lines:
      item.lines.length > 0
        ? item.lines.map((line) => ({
            materialId: line.materialId ?? '',
            quantity: valueToInput(line.quantity),
            unitCost: valueToInput(line.unitCost),
            supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
            nameSnapshot: line.nameSnapshot,
          }))
        : [emptyReturnLine()],
  }
}

export function buildSupplierReturnPayload(values: SupplierReturnFormValues) {
  return {
    supplierId: values.supplierId,
    workOrderId: values.workOrderId || undefined,
    vehicleId: values.vehicleId || undefined,
    supplierReturnNumber: values.supplierReturnNumber || undefined,
    notes: values.notes || undefined,
    lines: values.lines.map((line) => ({
      materialId: line.materialId || undefined,
      quantity: line.quantity,
      unitCost: line.unitCost || undefined,
      supplierReferenceSnapshot: line.supplierReferenceSnapshot || undefined,
      nameSnapshot: line.nameSnapshot,
    })),
  }
}
