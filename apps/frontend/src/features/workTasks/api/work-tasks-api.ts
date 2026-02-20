import { httpRequest } from '@/shared/api/http-client'
import type { CreateWorkTaskDto, WorkTask, WorkTaskStatus } from '@/features/workTasks/model/types'

export function getWorkTasksRequest(workOrderId: string) {
  const params = `?workOrderId=${encodeURIComponent(workOrderId)}`
  return httpRequest<WorkTask[]>(`/work-tasks${params}`)
}

export function createWorkTaskRequest(payload: CreateWorkTaskDto) {
  return httpRequest<WorkTask>('/work-tasks', {
    method: 'POST',
    body: payload,
  })
}

export function updateWorkTaskStatusRequest(id: string, status: WorkTaskStatus) {
  return httpRequest<WorkTask>(`/work-tasks/${id}/status`, {
    method: 'PATCH',
    body: { status },
  })
}

export function startWorkTaskRequest(id: string) {
  return httpRequest<WorkTask>(`/work-tasks/${id}/start`, {
    method: 'PATCH',
  })
}

export function stopWorkTaskRequest(id: string) {
  return httpRequest<WorkTask>(`/work-tasks/${id}/stop`, {
    method: 'PATCH',
  })
}
