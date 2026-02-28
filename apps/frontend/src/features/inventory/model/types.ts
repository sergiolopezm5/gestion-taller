import type { Material } from '@/features/materials/model/types'

export type InventoryItem = {
  id: string
  tenantId: string
  materialId: string
  quantity: number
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
  name: string
  brand: string
  unit: string
  onHand: number
  suggestedUnitPrice?: number | null
}
