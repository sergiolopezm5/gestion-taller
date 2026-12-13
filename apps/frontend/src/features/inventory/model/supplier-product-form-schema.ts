import { z } from 'zod'
import { INVENTORY_LIMITS } from '@/features/inventory/model/limits'
import type { SupplierProduct } from '@/features/inventory/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import '@/shared/forms/zod-es'

/** Producto de proveedor (coste y referencia de un material): mismas reglas que `CreateSupplierProductDto`. */
export const supplierProductFormSchema = z.object({
  supplierId: z.string().min(1, 'Selecciona un proveedor'),
  supplierReference: z.string().max(INVENTORY_LIMITS.supplierReference),
  lastCost: decimalString({ min: 0 }),
  lastDiscountPercent: decimalString({ min: 0, max: 100 }),
  preferred: z.boolean(),
})

export type SupplierProductFormValues = z.infer<typeof supplierProductFormSchema>

const input = (value: string | number | null | undefined) => (value === null || value === undefined ? '' : String(value))

export function supplierProductDefaults(link?: SupplierProduct | null): SupplierProductFormValues {
  return {
    supplierId: link?.supplierId ?? '',
    supplierReference: link?.supplierReference ?? '',
    lastCost: input(link?.lastCost),
    lastDiscountPercent: input(link?.lastDiscountPercent),
    preferred: link?.preferred ?? false,
  }
}

/** Cuerpo para el servidor: los textos vacíos se omiten. */
export function supplierProductPayload(values: SupplierProductFormValues) {
  return {
    supplierId: values.supplierId,
    supplierReference: values.supplierReference.trim() || undefined,
    lastCost: values.lastCost.trim() || undefined,
    lastDiscountPercent: values.lastDiscountPercent.trim() || undefined,
    preferred: values.preferred,
  }
}
