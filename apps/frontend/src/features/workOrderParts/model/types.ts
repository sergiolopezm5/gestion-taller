export type DecimalLike = string | number
export type WorkOrderPartStockEffect = 'NONE' | 'CONSUME'

export type WorkOrderPart = {
  id: string
  tenantId: string
  workOrderId: string
  serviceId: string | null
  laborId: string | null
  inventoryItemId: string | null
  materialId?: string | null
  position: number
  isPlaceholder?: boolean
  placeholderLabel?: string | null
  placeholderCategory?: string | null
  placeholderRequired?: boolean
  nameSnapshot: string
  referenceSnapshot: string | null
  unit?: string | null
  quantity: DecimalLike
  unitPriceSnapshot: DecimalLike | null
  discountAmount: DecimalLike | null
  supplierIdSnapshot?: string | null
  costSnapshot?: DecimalLike | null
  supplierDiscountSnapshotPercent?: DecimalLike | null
  saleUnitPriceSnapshot?: DecimalLike | null
  saleDiscountPercent?: DecimalLike | null
  saleDiscountAmount?: DecimalLike | null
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
  material?: {
    id: string
    sku: string
    name: string
    brand: string
    unit: string
  } | null
  supplierSnapshot?: {
    id: string
    name: string
  } | null
}

export type CreateWorkOrderPartDto = {
  serviceId?: string | null
  laborId?: string | null
  inventoryItemId?: string | null
  isPlaceholder?: boolean
  placeholderLabel?: string
  placeholderCategory?: string | null
  placeholderRequired?: boolean
  nameSnapshot?: string
  referenceSnapshot?: string | null
  unit?: string | null
  quantity: DecimalLike
  unitPriceSnapshot?: DecimalLike | null
  discountAmount?: DecimalLike | null
  supplierIdSnapshot?: string | null
  costSnapshot?: DecimalLike | null
  supplierDiscountSnapshotPercent?: DecimalLike | null
  saleUnitPriceSnapshot?: DecimalLike | null
  saleDiscountPercent?: DecimalLike | null
  saleDiscountAmount?: DecimalLike | null
  tags?: string[]
  tagColors?: Record<string, WorkflowTagColorKey>
  stockEffect?: WorkOrderPartStockEffect
}

export type UpdateWorkOrderPartDto = Partial<{
  serviceId: string | null
  laborId: string | null
  inventoryItemId: string | null
  isPlaceholder: boolean
  placeholderLabel: string
  placeholderCategory: string | null
  placeholderRequired: boolean
  nameSnapshot: string
  referenceSnapshot: string | null
  unit: string | null
  position: number
  quantity: DecimalLike
  unitPriceSnapshot: DecimalLike | null
  discountAmount: DecimalLike | null
  supplierIdSnapshot: string | null
  costSnapshot: DecimalLike | null
  supplierDiscountSnapshotPercent: DecimalLike | null
  saleUnitPriceSnapshot: DecimalLike | null
  saleDiscountPercent: DecimalLike | null
  saleDiscountAmount: DecimalLike | null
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
