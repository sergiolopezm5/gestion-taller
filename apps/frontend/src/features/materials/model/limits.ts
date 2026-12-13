/**
 * Longitudes máximas del material. Mismos valores que el `@MaxLength` de `CreateMaterialDto` / `UpdateMaterialDto` (D-382).
 * Nunca mayores que los del material de la OT (`WORK_ORDER_PART_LIMITS`): nombre, SKU y unidad se copian a él.
 */
export const MATERIAL_LIMITS = {
  name: 200,
  brand: 60,
  unit: 60,
  sku: 60,
  ean: 60,
  manufacturerRef: 60,
  location: 60,
  tireSpeedIndex: 10,
  description: 2000,
} as const
