export type SupplierReturnStatus = 'DRAFT' | 'CONFIRMED' | 'CANCELLED'

export type SupplierReturnLine = {
  id: string
  tenantId: string
  supplierReturnId: string
  goodsReceiptLineId?: string | null
  supplierInvoiceLineId?: string | null
  workOrderId?: string | null
  vehicleId?: string | null
  materialId?: string | null
  quantity: string | number
  unitCost?: string | number | null
  supplierReferenceSnapshot?: string | null
  nameSnapshot: string
  inventoryMovementId?: string | null
  createdAt: string
}

export type SupplierReturn = {
  id: string
  tenantId: string
  supplierId: string
  workOrderId?: string | null
  vehicleId?: string | null
  internalNumber: string
  supplierReturnNumber?: string | null
  status: SupplierReturnStatus
  notes?: string | null
  createdAt: string
  updatedAt: string
  confirmedAt?: string | null
  supplier?: {
    id: string
    name: string
  }
  lines: SupplierReturnLine[]
}
