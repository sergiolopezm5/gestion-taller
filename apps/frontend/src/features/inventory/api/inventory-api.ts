import { httpRequest } from '@/shared/api/http-client'
import type { AdjustInventoryDto, InventoryItem, InventorySearchItem } from '@/features/inventory/model/types'

export function getInventoryRequest() {
  return httpRequest<InventoryItem[]>('/inventory')
}

export function adjustInventoryRequest(materialId: string, payload: AdjustInventoryDto) {
  return httpRequest<InventoryItem>(`/inventory/${materialId}/adjust`, {
    method: 'POST',
    body: payload,
  })
}

export function getInventorySearchRequest(params: { q: string; limit?: number }) {
  const query = new URLSearchParams({ q: params.q })
  if (params.limit) query.set('limit', String(params.limit))
  return httpRequest<InventorySearchItem[]>(`/inventory/search?${query.toString()}`)
}
