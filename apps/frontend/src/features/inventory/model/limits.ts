/** Longitudes máximas del inventario. Mismos valores que el `@MaxLength` de sus DTO (D-382). */
export const INVENTORY_LIMITS = {
  /** Nota del ajuste de stock (`AdjustInventoryDto.note`). */
  adjustNote: 2000,
  /** Nombre de categoría y de subcategoría. */
  categoryName: 60,
  /** `supplierReference` del producto de proveedor. */
  supplierReference: 60,
  /** Búsqueda (`SearchInventoryDto.q`). */
  search: 200,
} as const
