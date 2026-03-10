import { httpRequest } from '@/shared/api/http-client'
import type { PurchaseRequest } from '@/features/purchaseRequests/model/types'

export function getPurchaseRequestsRequest() {
  return httpRequest<PurchaseRequest[]>('/purchase-requests')
}

export function getPurchaseRequestRequest(id: string) {
  return httpRequest<PurchaseRequest>(`/purchase-requests/${id}`)
}

export function createPurchaseRequestRequest(payload: Record<string, unknown>) {
  return httpRequest<PurchaseRequest>('/purchase-requests', {
    method: 'POST',
    body: payload,
  })
}

export function updatePurchaseRequestRequest(id: string, payload: Record<string, unknown>) {
  return httpRequest<PurchaseRequest>(`/purchase-requests/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function convertPurchaseRequestRequest(id: string, payload: Record<string, unknown>) {
  return httpRequest<{
    purchaseRequest: PurchaseRequest
    purchaseOrder: unknown
    purchaseOrders?: unknown[]
    convertedLineIds: string[]
  }>(`/purchase-requests/${id}/convert-to-purchase-order`, {
    method: 'POST',
    body: payload,
  })
}

export function deletePurchaseRequestRequest(id: string) {
  return httpRequest<{ id: string; deleted: boolean }>(`/purchase-requests/${id}`, {
    method: 'DELETE',
  })
}
