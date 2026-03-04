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
