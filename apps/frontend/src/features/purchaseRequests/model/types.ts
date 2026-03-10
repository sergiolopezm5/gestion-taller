export type PurchaseRequestStatus =
  | 'DRAFT'
  | 'REQUESTED'
  | 'PARTIALLY_ORDERED'
  | 'ORDERED'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CANCELLED'

export type PurchaseRequestLine = {
  id: string
  tenantId: string
  purchaseRequestId: string
  materialId?: string | null
  workOrderId?: string | null
  vehicleId?: string | null
  description: string
  estimatedReference?: string | null
  quantity: string | number
  orderedQuantity: string | number
  receivedQuantity: string | number
  notes?: string | null
  status: PurchaseRequestStatus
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
}

export type PurchaseRequest = {
  id: string
  tenantId: string
  internalNumber: string
  status: PurchaseRequestStatus
  workOrderId?: string | null
  vehicleId?: string | null
  notes?: string | null
  requestedAt?: string | null
  createdAt: string
  updatedAt: string
  workOrder?: {
    id: string
    internalNumber?: string
    status?: string
  } | null
  vehicle?: {
    id: string
    plate: string
    brand?: string | null
    model?: string | null
    vin?: string | null
  } | null
  lines: PurchaseRequestLine[]
}
