import type {
  InventoryCategory,
  InventoryItem,
  InventoryScopeSettings,
  InventorySubcategory,
  TenantInventorySettings,
} from '@/features/inventory/model/types'

export function normalizeInventorySettingsForm(
  value: TenantInventorySettings | null | undefined,
) {
  return {
    defaultTaxPercent: valueToInput(value?.defaultTaxPercent),
    defaultMarginPercent: valueToInput(value?.defaultMarginPercent),
    defaultDiscountPercent: valueToInput(value?.defaultDiscountPercent),
    defaultMinStock: valueToInput(value?.defaultMinStock),
  }
}

export function normalizeInventoryScopeSettingsForm(
  value: InventoryScopeSettings | null | undefined,
) {
  return {
    taxPercent: valueToInput(value?.taxPercent),
    marginPercent: valueToInput(value?.marginPercent),
    discountPercent: valueToInput(value?.discountPercent),
    minStock: valueToInput(value?.minStock),
  }
}

export function sortSubcategories(
  subcategories: InventorySubcategory[],
  categoryId: string,
) {
  return subcategories
    .filter((item) => item.categoryId === categoryId)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
}

export function getInventoryRowSearchText(item: InventoryItem) {
  return [
    item.material.sku ?? '',
    item.material.ean ?? '',
    item.material.manufacturerRef ?? '',
    item.material.name ?? '',
    item.material.brand ?? '',
  ]
    .join(' ')
    .toLowerCase()
}

export function isLowStockItem(item: InventoryItem) {
  const min = item.effectiveMinStock ?? null
  const onHand = item.onHand ?? item.quantity
  return min !== null && min !== undefined && onHand <= min
}


export function valueToInput(value: string | number | null | undefined) {
  if (value === null || value === undefined) return ''
  return String(value)
}

export function emptyToUndefined(value: string) {
  return value.trim() ? value.trim() : undefined
}

export function emptyToNumberOrUndefined(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function inventoryCategoryLabel(
  item: InventoryCategory,
  subcategories: InventorySubcategory[],
) {
  const count = subcategories.filter((sub) => sub.categoryId === item.id).length
  return `${item.name}${count ? ` · ${count} subcategorias` : ''}`
}
