export type PurchaseOrderStatus = 'DRAFT' | 'SENT' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED'

export type PurchaseOrderLine = {
  id: string
  tenantId: string
  purchaseOrderId: string
  materialId: string
  quantity: string | number
  unitCost: string | number | null
  supplierReferenceSnapshot: string | null
  nameSnapshot: string
  createdAt: string
  updatedAt: string
}

export type PurchaseOrder = {
  id: string
  tenantId: string
  supplierId: string
  poNumber: string
  status: PurchaseOrderStatus
  notes: string | null
  orderedAt: string
  createdAt: string
  updatedAt: string
  supplier?: {
    id: string
    name: string
  }
  lines: PurchaseOrderLine[]
}
