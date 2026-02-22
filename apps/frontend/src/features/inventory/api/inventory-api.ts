import { httpRequest } from '@/shared/api/http-client'
import type { AdjustInventoryDto, InventoryItem } from '@/features/inventory/model/types'

export function getInventoryRequest() {
  return httpRequest<InventoryItem[]>('/inventory')
}

export function adjustInventoryRequest(materialId: string, payload: AdjustInventoryDto) {
  return httpRequest<InventoryItem>(`/inventory/${materialId}/adjust`, {
    method: 'POST',
    body: payload,
  })
}
