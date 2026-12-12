import type { Material } from '@/features/materials/model/types'

export type InventoryItem = {
  id: string
  tenantId: string
  materialId: string
  quantity: number
  onHand?: number
  reserved?: number
  lastCost?: number | null
  averageCost?: number | null
  effectiveMinStock?: number | null
  preferredSupplier?: {
    id: string
    supplierId: string
    supplierName: string | null
    lastCost: number | null
    lastDiscountPercent: number | null
    preferred: boolean
  } | null
  createdAt: string
  updatedAt: string
  material: Material
}

export type AdjustInventoryDto = {
  delta: number
  note?: string
}

export type InventorySearchItem = {
  inventoryItemId: string
  materialId: string
  sku: string
  ean?: string | null
  manufacturerRef?: string | null
  name: string
  brand: string
  unit: string
  onHand: number
  type?: 'STANDARD' | 'TIRE'
  suggestedUnitPrice?: number | null
}

export type InventoryCategory = {
  id: string
  tenantId: string
  name: string
  position: number
  createdAt: string
  updatedAt: string
}

export type InventorySubcategory = {
  id: string
  tenantId: string
  categoryId: string
  name: string
  position: number
  createdAt: string
  updatedAt: string
}

export type TenantInventorySettings = {
  tenantId: string
  defaultTaxPercent: string | number | null
  defaultMarginPercent: string | number
  defaultDiscountPercent: string | number
  defaultMinStock: string | number
  updatedAt: string
}

export type InventoryScopeSettings = {
  id?: string
  categoryId?: string
  subcategoryId?: string
  taxPercent: string | number | null
  marginPercent: string | number | null
  discountPercent: string | number | null
  minStock: string | number | null
}

export type SupplierProduct = {
  id: string
  tenantId: string
  supplierId: string
  materialId: string
  supplierReference: string | null
  lastCost: string | number | null
  lastDiscountPercent: string | number | null
  preferred: boolean
  createdAt: string
  updatedAt: string
  supplier?: {
    id: string
    name: string
  }
}

export type InventoryMovement = {
  id: string
  reason: string
  unitCostSnapshot?: string | number | null
  deltaOnHand: string | number
  quantity?: string | number | null
  note?: string | null
  refType?: string | null
  createdAt: string
}

export type SuggestedSalePrice = {
  materialId: string
  supplierId: string | null
  suggestedSaleUnitPrice: number | null
  suggestedNetUnitPrice: number | null
  effectiveTaxPercent: number | null
}

export type PendingNormalizationMaterial = {
  id: string
  tenantId: string
  sku: string
  manufacturerRef?: string | null
  name: string
  brand: string
  unit: string
  pendingNormalization: boolean
  createdAt: string
  inventoryItem?: {
    id: string
    onHand: string | number
    reserved: string | number
  } | null
}
