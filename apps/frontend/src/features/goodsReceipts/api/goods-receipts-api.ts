import { httpRequest } from '@/shared/api/http-client'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'

export function getGoodsReceiptsRequest() {
  return httpRequest<GoodsReceipt[]>('/goods-receipts')
}

export function getGoodsReceiptRequest(id: string) {
  return httpRequest<GoodsReceipt>(`/goods-receipts/${id}`)
}

export function createGoodsReceiptRequest(payload: Record<string, unknown>) {
  return httpRequest<GoodsReceipt>('/goods-receipts', {
    method: 'POST',
    body: payload,
  })
}

export function updateGoodsReceiptRequest(id: string, payload: Record<string, unknown>) {
  return httpRequest<GoodsReceipt>(`/goods-receipts/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function confirmGoodsReceiptRequest(id: string) {
  return httpRequest<GoodsReceipt>(`/goods-receipts/${id}/confirm`, {
    method: 'POST',
  })
}

export function deleteGoodsReceiptRequest(id: string) {
  return httpRequest<{ id: string; deleted: boolean }>(`/goods-receipts/${id}`, {
    method: 'DELETE',
  })
}
