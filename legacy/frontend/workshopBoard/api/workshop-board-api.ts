import { httpRequest } from '@/shared/api/http-client'
import type {
  StagingKitStatus,
  StagingSlot,
  UpdateStagingSlotDto,
  UpdateWorkshopPlanDto,
  WorkshopBacklogResponse,
  WorkshopBoardResponse,
} from '@/features/workshopBoard/model/types'

export function getWorkshopBoardRequest(date: string) {
  return httpRequest<WorkshopBoardResponse>(
    `/workshop-board?date=${encodeURIComponent(date)}`,
  )
}

export function getWorkshopBacklogRequest() {
  return httpRequest<WorkshopBacklogResponse>('/workshop-board/backlog')
}

export function updateWorkshopPlanRequest(payload: UpdateWorkshopPlanDto) {
  return httpRequest<{ date: string; revision: number }>('/workshop-board/plan', {
    method: 'PUT',
    body: payload,
  })
}

export function runWorkshopLaborActionRequest(
  laborId: string,
  action: 'start' | 'stop' | 'complete' | 'reopen',
) {
  return httpRequest<unknown>(`/workshop-board/labors/${laborId}/${action}`, {
    method: 'POST',
  })
}

export function getStagingSlotsRequest(availableOnly = false) {
  const suffix = availableOnly ? '/available' : ''
  return httpRequest<StagingSlot[]>(`/workshop-board/staging-slots${suffix}`)
}

export function createStagingSlotRequest(code: string) {
  return httpRequest<StagingSlot>('/workshop-board/staging-slots', {
    method: 'POST',
    body: { code },
  })
}

export function updateStagingSlotRequest(slotId: string, payload: UpdateStagingSlotDto) {
  return httpRequest<StagingSlot>(`/workshop-board/staging-slots/${slotId}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteStagingSlotRequest(slotId: string) {
  return httpRequest<StagingSlot>(`/workshop-board/staging-slots/${slotId}`, {
    method: 'DELETE',
  })
}

export function assignStagingSlotRequest(
  workOrderId: string,
  payload: { stagingSlotId: string; kitStatus?: StagingKitStatus },
) {
  return httpRequest<unknown>(`/workshop-board/work-orders/${workOrderId}/staging`, {
    method: 'POST',
    body: payload,
  })
}

export function updateStagingAssignmentRequest(
  workOrderId: string,
  payload: { kitStatus?: StagingKitStatus; needsReview?: boolean },
) {
  return httpRequest<unknown>(`/workshop-board/work-orders/${workOrderId}/staging`, {
    method: 'PATCH',
    body: payload,
  })
}

export function releaseStagingSlotRequest(workOrderId: string) {
  return httpRequest<unknown>(`/workshop-board/work-orders/${workOrderId}/staging`, {
    method: 'DELETE',
  })
}

export function addStagingPickupNoteRequest(workOrderId: string, note: string) {
  return httpRequest<unknown>(
    `/workshop-board/work-orders/${workOrderId}/staging/pickup-note`,
    { method: 'POST', body: { note } },
  )
}
