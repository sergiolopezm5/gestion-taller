import type { InventorySubcategory } from '@/features/inventory/model/types'
import { emptyToNumberOrUndefined, emptyToUndefined, sortSubcategories } from '@/features/inventory/lib/ui'
import type { MaterialFormValues } from '@/features/materials/model/material-form-schema'
import type { CreateMaterialDto } from '@/features/materials/model/types'

export const UNIT_OPTIONS = [
  { value: 'ud', label: 'Unidad (ud)' },
  { value: 'par', label: 'Par' },
  { value: 'juego', label: 'Juego' },
  { value: 'caja', label: 'Caja' },
  { value: 'rollo', label: 'Rollo' },
  { value: 'kg', label: 'Kilogramo (kg)' },
  { value: 'g', label: 'Gramo (g)' },
  { value: 'L', label: 'Litro (L)' },
  { value: 'mL', label: 'Mililitro (mL)' },
  { value: 'm', label: 'Metro (m)' },
  { value: 'cm', label: 'Centímetro (cm)' },
  { value: 'mm', label: 'Milímetro (mm)' },
]

export type MaterialFormMode = 'STANDARD' | 'TIRE'

/** Cuerpo para el servidor: los vacíos se omiten y las medidas de neumático solo van en ese modo. */
export function materialFormPayload(values: MaterialFormValues, mode: MaterialFormMode): CreateMaterialDto {
  const base = {
    ean: values.ean.trim() || undefined,
    manufacturerRef: values.manufacturerRef.trim() || undefined,
    name: values.name.trim(),
    brand: values.brand.trim(),
    unit: values.unit.trim(),
    categoryId: values.categoryId || null,
    subcategoryId: values.subcategoryId || null,
    location: values.location.trim() || undefined,
    description: values.description.trim() || undefined,
    type: mode,
    salePriceBase: emptyToUndefined(values.salePriceBase),
    marginOverridePercent: emptyToUndefined(values.marginOverridePercent),
    taxOverridePercent: emptyToUndefined(values.taxOverridePercent),
    discountOverridePercent: emptyToUndefined(values.discountOverridePercent),
    discountOverrideAmount: emptyToUndefined(values.discountOverrideAmount),
    minStockOverride: emptyToUndefined(values.minStockOverride),
  }

  if (mode === 'TIRE') {
    return {
      ...base,
      tireWidth: emptyToNumberOrUndefined(values.tireWidth),
      tireProfile: emptyToNumberOrUndefined(values.tireProfile),
      tireRim: emptyToNumberOrUndefined(values.tireRim),
      tireLoadIndex: emptyToNumberOrUndefined(values.tireLoadIndex),
      tireSpeedIndex: values.tireSpeedIndex.trim() || undefined,
      tireSeason: values.tireSeason || undefined,
    }
  }

  return base
}

export function getScopedSubcategories(
  subcategories: InventorySubcategory[],
  categoryId: string,
) {
  return categoryId ? sortSubcategories(subcategories, categoryId) : []
}

/** Datos con los que el servidor calcula el SKU previsto (jerarquía y marca). */
export function getSkuPreviewRequestPayload(
  values: Pick<MaterialFormValues, 'brand' | 'categoryId' | 'subcategoryId'>,
  mode: MaterialFormMode,
) {
  return {
    type: mode,
    brand: values.brand.trim() || undefined,
    categoryId: values.categoryId || null,
    subcategoryId: values.subcategoryId || null,
  }
}

export function getSkuPreviewPlaceholder(mode: MaterialFormMode) {
  return mode === 'TIRE' ? 'NEU-GEN-0001' : 'MAT-GEN-0001'
}
