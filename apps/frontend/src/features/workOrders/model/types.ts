export type WorkOrderStatus =
  | 'RECEIVED'
  | 'IN_PROGRESS'
  | 'WAITING_PARTS'
  | 'PENDING_REPAIR'
  | 'DONE'
  | 'CANCELLED'
export type WorkOrderPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
export type WorkOrderTagColorKey =
  | 'slate'
  | 'gray'
  | 'red'
  | 'orange'
  | 'amber'
  | 'green'
  | 'teal'
  | 'blue'
  | 'indigo'
  | 'rose'

export type WorkOrderListItem = {
  id: string
  internalNumber: string
  tenantId: string
  customerId: string | null
  vehicleId: string | null
  status: WorkOrderStatus
  priority: WorkOrderPriority
  tags: string[]
  tagColors?: Record<string, WorkOrderTagColorKey>
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  consentGiven: boolean
  createdAt: string
  updatedAt: string
  customer: {
    id: string
    name: string
  } | null
  vehicle: {
    id: string
    plate: string
    brand?: string | null
    model?: string | null
  } | null
}

export type WorkOrderDetail = {
  id: string
  internalNumber: string
  tenantId: string
  customerId: string | null
  vehicleId: string | null
  status: WorkOrderStatus
  priority?: WorkOrderPriority
  tags: string[]
  tagColors?: Record<string, WorkOrderTagColorKey>
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  consentGiven: boolean
  createdAt: string
  updatedAt: string
  customer: {
    id: string
    name: string
    email?: string | null
    phone?: string | null
  } | null
  vehicle: {
    id: string
    plate: string
    brand?: string | null
    model?: string | null
    vin?: string | null
  } | null
}

export type CreateWorkOrderDto = {
  customerId?: string | null
  vehicleId?: string | null
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  consentGiven?: boolean
}

export type UpdateWorkOrderDto = {
  customerId?: string | null
  vehicleId?: string | null
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
}

export type WorkOrderProcurementLineStatus = 'PENDING' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED'

export type WorkOrderProcurementReceipt = {
  goodsReceiptId: string
  internalNumber: string
  receivedAt: string
  quantity: string | number
}

export type WorkOrderProcurementLine = {
  id: string
  materialId: string | null
  estimatedReferenceSnapshot?: string | null
  supplierReferenceSnapshot?: string | null
  nameSnapshot: string
  orderedQuantity: string | number
  receivedQuantity: string | number
  pendingQuantity: string | number
  status: WorkOrderProcurementLineStatus
  receipts: WorkOrderProcurementReceipt[]
}

export type WorkOrderProcurementOrder = {
  id: string
  supplierId: string | null
  supplier?: {
    id: string
    name: string
  } | null
  internalNumber: string
  supplierOrderNumber?: string | null
  status: string
  orderedAt: string
  notes?: string | null
  lines: WorkOrderProcurementLine[]
}

export type WorkOrderProcurementRequestLine = {
  id: string
  materialId: string | null
  estimatedReference?: string | null
  description: string
  requestedQuantity: string | number
  orderedQuantity: string | number
  receivedQuantity: string | number
  pendingQuantity: string | number
  status: WorkOrderProcurementLineStatus
  linkedPurchaseOrders: Array<{
    id: string
    internalNumber: string
    status: string
  }>
}

export type WorkOrderProcurementRequest = {
  id: string
  internalNumber: string
  status: string
  requestedAt?: string | null
  createdAt: string
  notes?: string | null
  lines: WorkOrderProcurementRequestLine[]
}

export type WorkOrderProcurementSummary = {
  workOrderId: string
  workOrderInternalNumber?: string
  purchaseRequests?: WorkOrderProcurementRequest[]
  purchaseOrders: WorkOrderProcurementOrder[]
}
