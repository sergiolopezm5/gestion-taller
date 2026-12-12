import { z } from 'zod'
import { WORK_ORDER_PART_LIMITS as L } from '@/features/workOrderParts/model/limits'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import '@/shared/forms/zod-es'

/**
 * Esquema del editor de material de la OT. Mismos límites y reglas decimales que
 * `CreateWorkOrderPartDto` / `UpdateWorkOrderPartDto`. El nombre solo es obligatorio si el
 * material no viene del inventario.
 */
export const partFormSchema = z
  .object({
    serviceId: z.string(),
    laborId: z.string(),
    inventoryItemId: z.string(),
    supplierIdSnapshot: z.string(),
    nameSnapshot: z.string().max(L.name),
    referenceSnapshot: z.string().max(L.reference),
    quantity: decimalString({ min: 0 }).refine((value) => value.trim() !== '', 'Obligatorio'),
    unitPriceSnapshot: decimalString({ min: 0 }),
    costSnapshot: decimalString({ min: 0 }),
    supplierDiscountSnapshotPercent: decimalString({ min: 0, max: 100 }),
    saleDiscountPercent: decimalString({ min: 0, max: 100 }),
    tagsText: z.string(),
  })
  .superRefine((values, ctx) => {
    if (!values.inventoryItemId && !values.nameSnapshot.trim()) {
      ctx.addIssue({ code: 'custom', path: ['nameSnapshot'], message: 'Obligatorio' })
    }
  })

export type PartFormValues = z.infer<typeof partFormSchema>

export function partFormDefaults(
  part: WorkOrderPart | null,
  presetServiceId?: string | null,
  presetLaborId?: string | null,
): PartFormValues {
  return {
    serviceId: part?.serviceId ?? presetServiceId ?? '',
    laborId: part?.laborId ?? presetLaborId ?? '',
    inventoryItemId: part?.inventoryItemId ?? '',
    supplierIdSnapshot: part?.supplierIdSnapshot ?? '',
    nameSnapshot: part?.nameSnapshot ?? '',
    referenceSnapshot: part?.referenceSnapshot ?? '',
    quantity: part ? String(part.quantity) : '1',
    unitPriceSnapshot:
      part?.saleUnitPriceSnapshot != null
        ? String(part.saleUnitPriceSnapshot)
        : part?.unitPriceSnapshot != null
          ? String(part.unitPriceSnapshot)
          : '',
    costSnapshot: part?.costSnapshot != null ? String(part.costSnapshot) : '',
    supplierDiscountSnapshotPercent:
      part?.supplierDiscountSnapshotPercent != null ? String(part.supplierDiscountSnapshotPercent) : '',
    saleDiscountPercent: part?.saleDiscountPercent != null ? String(part.saleDiscountPercent) : '',
    tagsText: (part?.tags ?? []).join(', '),
  }
}

/** Rutas del DTO que el formulario nombra distinto: el precio de venta se envía como `unitPriceSnapshot` y `saleUnitPriceSnapshot`; `tags` es `tagsText`. */
export function mapPartServerPath(path: string): string | undefined {
  if (path === 'saleUnitPriceSnapshot') return 'unitPriceSnapshot'
  if (path === 'tags' || path.startsWith('tags.')) return 'tagsText'
  return undefined
}
