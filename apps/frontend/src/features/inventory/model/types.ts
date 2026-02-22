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
