export type WorkTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'BLOCKED' | 'CANCELLED'

export type WorkTask = {
  id: string
  tenantId: string
  workOrderId: string
  title: string
  description?: string | null
  status: WorkTaskStatus
  type?: string | null
  assignedUserId?: string | null
  startedAt?: string | null
  finishedAt?: string | null
  minutesSpent: number
  createdAt: string
  updatedAt: string
}

export type CreateWorkTaskDto = {
  workOrderId: string
  title: string
  description?: string
  type?: string
  assignedUserId?: string
}
