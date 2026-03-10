export type SupplierInvoiceReconciliationStatus = 'PENDING' | 'MATCHED' | 'MISMATCH'

export type SupplierInvoiceLine = {
  id: string
  tenantId: string
  supplierInvoiceId: string
  goodsReceiptLineId?: string | null
  purchaseOrderLineId?: string | null
  purchaseRequestLineId?: string | null
  workOrderId?: string | null
  vehicleId?: string | null
  materialId?: string | null
  quantity: string | number
  unitCost: string | number
  supplierDiscountPercent?: string | number | null
  supplierTaxPercent?: string | number | null
  unitCostNet: string | number
  totalNet: string | number
  supplierReferenceSnapshot?: string | null
  oemReferenceSnapshot?: string | null
  nameSnapshot: string
  inventoryMovementId?: string | null
  createdAt: string
  goodsReceiptLine?: {
    id: string
    goodsReceiptId: string
  } | null
}

export type SupplierInvoice = {
  id: string
  tenantId: string
  supplierId: string
  workOrderId?: string | null
  internalNumber: string
  invoiceNumber: string | null
  invoiceDate: string
  totalNet?: string | number | null
  totalTax?: string | number | null
  totalGross?: string | number | null
  notes?: string | null
  receivedWithoutDeliveryNote?: boolean
  reconciliationStatus?: SupplierInvoiceReconciliationStatus
  reconciliationDiff?: unknown
  createdAt: string
  updatedAt?: string
  supplier?: {
    id: string
    name: string
  }
  lines?: SupplierInvoiceLine[]
  receipts?: Array<{
    id: string
    goodsReceiptId: string
    supplierInvoiceId: string
    goodsReceipt?: {
      id: string
      internalNumber: string
      lines?: Array<{
        id: string
      }>
    }
  }>
}
