export type GoodsReceiptLine = {
  id: string
  tenantId: string
  goodsReceiptId: string
  materialId: string
  quantity: string | number
  unitCost: string | number
  supplierDiscountPercent: string | number | null
  supplierTaxPercent: string | number | null
  unitCostNet: string | number
  totalNet: string | number
  supplierReferenceSnapshot: string | null
  nameSnapshot: string
  createdAt: string
}

export type GoodsReceipt = {
  id: string
  tenantId: string
  supplierId: string
  purchaseOrderId: string | null
  receiptNumber: string
  receivedAt: string
  createdAt: string
  lines: GoodsReceiptLine[]
}
