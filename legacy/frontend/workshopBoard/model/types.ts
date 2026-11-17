import type { UserRole } from '@/features/auth/model/types'

export type WorkshopLaborStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'
export type WorkshopExecutionStatus = WorkshopLaborStatus | 'PAUSED' | 'BLOCKED'
export type WorkshopPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
export type StagingKitStatus = 'PENDING' | 'PARTIAL' | 'READY'

export type WorkshopMechanic = {
  id: string
  email: string
  displayName: string | null
  role: UserRole
}

export type WorkshopPart = {
  id: string
  nameSnapshot: string
  referenceSnapshot: string | null
  quantity: number | string
}

export type WorkshopStagingAssignment = {
  id: string
  kitStatus: StagingKitStatus
  needsReview: boolean
  pickupNote: string | null
  stagingSlot: { id: string; code: string }
}

export type WorkshopLabor = {
  id: string
  name: string
  description: string | null
  status: WorkshopLaborStatus
  executionStatus: WorkshopExecutionStatus
  mechanicId: string | null
  plannedDate: string | null
  plannedPosition: number | null
  estimatedMinutes: number | null
  completedAt: string | null
  activeTimeEntry: {
    id: string
    userId: string
    startedAt: string
  } | null
  isBlocked: boolean
  isOverdue: boolean
  service: { id: string; name: string } | null
  workOrder: {
    id: string
    internalNumber: string
    status: string
    priority: WorkshopPriority
    plate: string | null
    vehicle: {
      id: string
      brand: string | null
      model: string | null
    } | null
    progress: { completed: number; total: number }
  }
  staging: WorkshopStagingAssignment | null
  parts: WorkshopPart[]
  remainingParts: number
}

export type WorkshopQueue = {
  mechanic: WorkshopMechanic
  labors: WorkshopLabor[]
}

export type WorkshopBoardResponse = {
  date: string
  revision: number
  timeZone: string
  queues: WorkshopQueue[]
  completedToday: WorkshopLabor[]
}

export type WorkshopBacklogResponse = { labors: WorkshopLabor[] }

export type UpdateWorkshopPlanDto = {
  date: string
  expectedRevision: number
  queues: Array<{ mechanicId: string; laborIds: string[] }>
}

export type StagingSlotAssignment = {
  id: string
  workOrder: {
    id: string
    internalNumber: string
    vehiclePlateText: string | null
  }
}

export type StagingSlot = {
  id: string
  code: string
  isActive: boolean
  createdAt?: string
  updatedAt?: string
  assignments?: StagingSlotAssignment[]
}

export type UpdateStagingSlotDto = {
  code?: string
  isActive?: boolean
}

export type WorkshopColumn = {
  id: string
  mechanic: WorkshopMechanic | null
  label: string
  isBacklog?: boolean
}
