export type WorkOrderPartStatus = 'REQUESTED' | 'RESERVED' | 'USED' | 'CANCELLED'

export type WorkOrderPart = {
  id: string
  tenantId: string
  workOrderId: string
  materialId: string
  qtyRequested: number
  qtyReserved: number
  qtyUsed: number
  status: WorkOrderPartStatus
  createdAt: string
  updatedAt: string
  material: {
    id: string
    sku: string
    name: string
    brand: string
    unit: string
  }
}

export type CreateWorkOrderPartDto = {
  materialId: string
  qtyRequested: number
}

export type ChangeWorkOrderPartQtyDto = {
  qty: number
}
