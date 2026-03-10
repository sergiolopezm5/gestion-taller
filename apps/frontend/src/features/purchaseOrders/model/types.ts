export type PurchaseOrderStatus = 'DRAFT' | 'CONFIRMED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED'

export type PurchaseOrderLine = {
  id: string
  tenantId: string
  purchaseOrderId: string
  materialId: string | null
  purchaseRequestLineId?: string | null
  workOrderId?: string | null
  vehicleId?: string | null
  quantity: string | number
  receivedQuantity?: string | number
  unitCost: string | number | null
  supplierDiscountPercent?: string | number | null
  supplierTaxPercent?: string | number | null
  supplierReferenceSnapshot: string | null
  oemReferenceSnapshot?: string | null
  estimatedReferenceSnapshot?: string | null
  nameSnapshot: string
  goodsReceiptLines?: Array<{
    id: string
    quantity: string | number
    goodsReceiptId: string
    goodsReceipt: {
      id: string
      internalNumber: string
      receivedAt: string
    }
  }>
  createdAt: string
  updatedAt: string
}

export type PurchaseOrder = {
  id: string
  tenantId: string
  supplierId: string | null
  workOrderId?: string | null
  vehicleId?: string | null
  internalNumber: string
  supplierOrderNumber?: string | null
  poNumber?: string | null
  status: PurchaseOrderStatus
  confirmedAt?: string | null
  notes: string | null
  orderedAt: string
  createdAt: string
  updatedAt: string
  supplier?: {
    id: string
    name: string
  }
  goodsReceipts?: Array<{
    id: string
    internalNumber: string
    receivedAt: string
  }>
  lines: PurchaseOrderLine[]
}
