import { httpRequest } from '@/shared/api/http-client'
import type { PurchaseOrder } from '@/features/purchaseOrders/model/types'

export function getPurchaseOrdersRequest() {
  return httpRequest<PurchaseOrder[]>('/purchase-orders')
}

export function getPurchaseOrderRequest(id: string) {
  return httpRequest<PurchaseOrder>(`/purchase-orders/${id}`)
}

export function createPurchaseOrderRequest(payload: Record<string, unknown>) {
  return httpRequest<PurchaseOrder>('/purchase-orders', {
    method: 'POST',
    body: payload,
  })
}

export function updatePurchaseOrderRequest(id: string, payload: Record<string, unknown>) {
  return httpRequest<PurchaseOrder>(`/purchase-orders/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function confirmPurchaseOrderRequest(id: string) {
  return httpRequest<PurchaseOrder>(`/purchase-orders/${id}/confirm`, {
    method: 'POST',
  })
}

export function deletePurchaseOrderRequest(id: string) {
  return httpRequest<{ id: string; deleted: boolean }>(`/purchase-orders/${id}`, {
    method: 'DELETE',
  })
}
