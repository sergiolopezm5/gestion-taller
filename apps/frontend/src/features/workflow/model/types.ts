export type WorkOrderStatus =
  | 'RECEIVED'
  | 'IN_PROGRESS'
  | 'WAITING_PARTS'
  | 'PENDING_REPAIR'
  | 'DONE'
  | 'CANCELLED'
export type WorkOrderPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
export type WorkflowCardMode = 'STANDARD' | 'CONDENSED'
export type WorkflowViewMode = 'COLUMNS' | 'LIST'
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

export type WorkflowColumn = {
  id: string
  name: string
  position: number
  isArchived: boolean
  mappedStatus: WorkOrderStatus | null
  count?: number
}

export type CreateWorkflowColumnDto = {
  name: string
  mappedStatus?: WorkOrderStatus
  position?: number
}

export type UpdateWorkflowColumnDto = {
  name?: string
  isArchived?: boolean
  mappedStatus?: WorkOrderStatus | null
}

export type WorkflowCard = {
  id: string
  internalNumber: string
  status: WorkOrderStatus
  workOrderColumnId: string | null
  priority: WorkOrderPriority
  tags: string[]
  tagColors?: Record<string, WorkflowTagColorKey>
  km: number | null
  consentGiven: boolean
  notes?: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  createdAt: string
  updatedAt: string
  customer: {
    id: string
    name: string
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

export type WorkflowBoardResponse = {
  columns: WorkflowColumn[]
  cardsByColumn: Record<string, WorkflowCard[]>
}

export type MoveWorkflowCardDto = {
  workOrderId: string
  toColumnId: string
  fromColumnId?: string
}

export type WorkflowCardPrefs = {
  tenantId: string
  userId: string
  mode: WorkflowCardMode
  visibleFields: string[]
  fieldOrder: string[]
  workflowViewMode?: WorkflowViewMode
  workflowListVisibleColumns?: string[]
  updatedAt: string | null
  isDefault: boolean
}

export type UpdateWorkflowCardPrefsDto = {
  mode: WorkflowCardMode
  visibleFields: string[]
  fieldOrder?: string[]
}

export type UpdateWorkflowCardTagsDto = {
  action: 'ADD' | 'REMOVE'
  tag: string
  colorKey?: WorkflowTagColorKey
}

export type UpdateWorkflowUiPrefsDto = {
  workflowViewMode?: WorkflowViewMode
  workflowListVisibleColumns?: string[]
}
