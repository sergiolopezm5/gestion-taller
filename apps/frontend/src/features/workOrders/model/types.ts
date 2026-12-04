export type WorkOrderStatus =
  | 'RECEIVED'
  | 'PENDING_APPROVAL'
  | 'WAITING_PARTS'
  | 'PENDING_REPAIR'
  | 'IN_PROGRESS'
  | 'DONE'
  | 'DELIVERED'
  | 'CANCELLED'
export type WorkOrderPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
export type WorkOrderConsentCaptureMethod = 'CANVAS' | 'HARDWARE'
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
  title?: string | null
  tenantId: string
  customerId: string | null
  vehicleId: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  status: WorkOrderStatus
  priority: WorkOrderPriority
  tags: string[]
  tagColors?: Record<string, WorkOrderTagColorKey>
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  estimatedMinutes: number
  workedMinutes: number
  billedMinutes: number
  consentGiven: boolean
  consent?: WorkOrderConsentSummary | null
  invoicedAt?: string | null
  invoiceNumber?: string | null
  promisedAt?: string | null
  checkedInAt?: string | null
  checkedOutAt?: string | null
  statusChangedAt?: string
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
  title?: string | null
  tenantId: string
  customerId: string | null
  vehicleId: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  status: WorkOrderStatus
  priority?: WorkOrderPriority
  tags: string[]
  tagColors?: Record<string, WorkOrderTagColorKey>
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  estimatedMinutes: number
  workedMinutes: number
  billedMinutes: number
  consentGiven: boolean
  consent?: WorkOrderConsent | null
  invoicedAt?: string | null
  invoiceNumber?: string | null
  promisedAt?: string | null
  checkedInAt?: string | null
  checkedOutAt?: string | null
  statusChangedAt?: string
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

export type WorkOrderConsentSummary = {
  id: string
  signerName?: string | null
  signedAt: string
  captureMethod: WorkOrderConsentCaptureMethod
  capturedByUserId?: string | null
}

export type WorkOrderConsent = WorkOrderConsentSummary & {
  tenantId: string
  workOrderId: string
  signatureImageDataUrl: string
  signatureMimeType: string
  deviceMetadata?: Record<string, unknown> | null
  consentTextSnapshot: string
  createdAt: string
  updatedAt: string
}

export type WorkOrderConsentSignatureDto = {
  signatureImageDataUrl: string
  signerName?: string | null
  signedAt?: string
  captureMethod?: WorkOrderConsentCaptureMethod
  deviceMetadata?: Record<string, unknown> | null
  consentTextSnapshot?: string | null
}

export type CreateWorkOrderDto = {
  title?: string | null
  customerId?: string | null
  vehicleId?: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  services?: Array<{
    name: string
    description?: string | null
    estimatedMinutes: number
  }>
  consentGiven?: boolean
  consentSignature?: WorkOrderConsentSignatureDto
}

export type UpdateWorkOrderDto = {
  title?: string | null
  customerId?: string | null
  vehicleId?: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  priority?: WorkOrderPriority
  promisedAt?: string | null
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

export type WorkOrderStatusChangeSource = 'MANUAL' | 'BOARD' | 'AUTO'

export type WorkOrderStatusHistoryEntry = {
  id: string
  fromStatus: WorkOrderStatus | null
  toStatus: WorkOrderStatus
  source: WorkOrderStatusChangeSource
  reason?: string | null
  createdAt: string
  user?: { id: string; displayName?: string | null; email: string } | null
}

export type ChangeWorkOrderStatusDto = {
  status: WorkOrderStatus
  expectedFromStatus?: WorkOrderStatus
  reason?: string
  force?: boolean
  source?: 'MANUAL' | 'BOARD'
}
