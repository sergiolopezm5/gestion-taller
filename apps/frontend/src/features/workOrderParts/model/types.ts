export type DecimalLike = string | number
export type WorkOrderPartStockEffect = 'NONE' | 'CONSUME'

export type WorkOrderPart = {
  id: string
  tenantId: string
  workOrderId: string
  serviceId: string | null
  laborId: string | null
  inventoryItemId: string | null
  position: number
  nameSnapshot: string
  referenceSnapshot: string | null
  quantity: DecimalLike
  unitPriceSnapshot: DecimalLike | null
  discountAmount: DecimalLike | null
  subtotalSnapshot: DecimalLike | null
  tags: string[]
  tagColors?: Record<string, WorkflowTagColorKey>
  stockEffect: WorkOrderPartStockEffect
  inventoryMovementId: string | null
  createdAt: string
  updatedAt: string
  service?: {
    id: string
    name: string
    status: string
    position: number
  } | null
  labor?: {
    id: string
    name: string
    status: string
    mechanicId: string | null
  } | null
  inventoryItem?: {
    id: string
    onHand?: DecimalLike | null
    reserved?: DecimalLike | null
    material?: {
      id: string
      sku: string
      name: string
      brand: string
      unit: string
    }
  } | null
}

export type CreateWorkOrderPartDto = {
  serviceId?: string | null
  laborId?: string | null
  inventoryItemId?: string | null
  nameSnapshot?: string
  referenceSnapshot?: string | null
  quantity: DecimalLike
  unitPriceSnapshot?: DecimalLike | null
  discountAmount?: DecimalLike | null
  tags?: string[]
  tagColors?: Record<string, WorkflowTagColorKey>
  stockEffect?: WorkOrderPartStockEffect
}

export type UpdateWorkOrderPartDto = Partial<{
  serviceId: string | null
  laborId: string | null
  nameSnapshot: string
  referenceSnapshot: string | null
  position: number
  quantity: DecimalLike
  unitPriceSnapshot: DecimalLike | null
  discountAmount: DecimalLike | null
  subtotalSnapshot: DecimalLike | null
  tags: string[]
  tagColors: Record<string, WorkflowTagColorKey>
}>

export type ReorderWorkOrderPartsDto = {
  serviceId?: string | null
  orderedIds: string[]
}

export type WorkflowTagColorKey =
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
