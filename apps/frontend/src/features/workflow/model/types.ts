import type {
  WorkOrderPriority,
  WorkOrderStatus,
} from '@/features/workOrders/model/types'

export type { WorkOrderPriority, WorkOrderStatus }
export type WorkflowCardMode = 'STANDARD' | 'CONDENSED'
export type WorkflowViewMode = 'COLUMNS' | 'LIST' | 'TODAY'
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

/** Columna del tablero: siempre corresponde a un estado de la OT. */
export type WorkflowColumn = {
  id: string
  name: string
  position: number
  /** Columna oculta en el tablero. */
  isArchived: boolean
  mappedStatus: WorkOrderStatus
  /** Minutos en el estado tras los que la OT se marca con alerta; null = sin aviso. */
  alertAfterMinutes?: number | null
  count?: number
}

export type UpdateWorkflowColumnDto = {
  name?: string
  isArchived?: boolean
  /** Null quita el aviso. Entre 5 y 86400. */
  alertAfterMinutes?: number | null
}

export type WorkflowStatusAlert = {
  overdue: boolean
  minutesInStatus: number
  /** Null si no hay límite, el estado es final o la OT está facturada. */
  limitMinutes: number | null
  overdueMinutes: number
}

export type WorkflowStaffRef = { id: string; name: string }

export type WorkflowCard = {
  id: string
  internalNumber: string
  title?: string | null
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
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  createdAt: string
  updatedAt: string
  statusChangedAt: string
  statusAlert?: WorkflowStatusAlert
  promisedAt: string | null
  checkedInAt: string | null
  checkedOutAt: string | null
  isOnSite: boolean
  isOverdue: boolean
  estimatedMinutes: number
  workedMinutes: number
  laborProgress: { done: number; total: number }
  mechanics: WorkflowStaffRef[]
  activeTimers: Array<{ id: string; startedAt: string; userId: string; userName: string }>
  pendingPurchaseLines: number
  shelf: { code: string; kitStatus: 'PENDING' | 'PARTIAL' | 'READY'; needsReview: boolean } | null
  nextSlot?: {
    id: string
    /** Null en una visita de solo día (usa `scheduledDate`). */
    startAt: string | null
    endAt: string | null
    scheduledDate?: string | null
    timing?: 'TIMED' | 'DAY_ONLY' | 'UNSCHEDULED'
    label: string
    mechanicName?: string | null
  } | null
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

export type WorkflowFilters = {
  search?: string
  priority?: WorkOrderPriority[]
  mechanicId?: string
  tag?: string
  onSite?: boolean
  overdue?: boolean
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
