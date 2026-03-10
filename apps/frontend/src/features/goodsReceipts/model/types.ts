export type GoodsReceiptLine = {
  id: string
  tenantId: string
  goodsReceiptId: string
  materialId: string | null
  purchaseOrderLineId?: string | null
  purchaseRequestLineId?: string | null
  workOrderId?: string | null
  vehicleId?: string | null
  quantity: string | number
  unitCost: string | number
  supplierDiscountPercent: string | number | null
  supplierTaxPercent: string | number | null
  unitCostNet: string | number
  totalNet: string | number
  supplierReferenceSnapshot: string | null
  oemReferenceSnapshot?: string | null
  nameSnapshot: string
  isUnexpected?: boolean
  inventoryMovementId?: string | null
  purchaseOrderLine?: {
    id: string
    purchaseOrderId: string
    purchaseOrder?: {
      id: string
      internalNumber: string
    }
  } | null
  purchaseRequestLine?: {
    id: string
    purchaseRequestId: string
    purchaseRequest?: {
      id: string
      internalNumber: string
    }
  } | null
  createdAt: string
}

export type GoodsReceipt = {
  id: string
  tenantId: string
  supplierId: string | null
  purchaseOrderId: string | null
  workOrderId?: string | null
  vehicleId?: string | null
  internalNumber: string
  supplierDeliveryNoteNumber?: string | null
  receiptNumber: string | null
  notes?: string | null
  receivedAt: string
  updatedAt?: string
  createdAt: string
  supplier?: {
    id: string
    name: string
  }
  purchaseOrder?: {
    id: string
    internalNumber: string
  } | null
  supplierInvoiceLinks?: Array<{
    id: string
    supplierInvoiceId: string
    goodsReceiptId: string
    supplierInvoice?: {
      id: string
      internalNumber: string
      invoiceNumber?: string | null
      reconciliationStatus?: string
    }
  }>
  lines: GoodsReceiptLine[]
}
