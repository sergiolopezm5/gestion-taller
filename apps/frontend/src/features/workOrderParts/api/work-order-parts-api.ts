import { httpRequest } from '@/shared/api/http-client'
import type {
  CreateWorkOrderPartDto,
  ReorderWorkOrderPartsDto,
  UpdateWorkOrderPartDto,
  WorkOrderPart,
} from '@/features/workOrderParts/model/types'

export function getWorkOrderPartsRequest(workOrderId: string) {
  return httpRequest<WorkOrderPart[]>(`/work-orders/${workOrderId}/parts`)
}

export function createWorkOrderPartRequest(workOrderId: string, payload: CreateWorkOrderPartDto) {
  return httpRequest<WorkOrderPart>(`/work-orders/${workOrderId}/parts`, {
    method: 'POST',
    body: payload,
  })
}

export function updateWorkOrderPartRequest(
  workOrderId: string,
  partId: string,
  payload: UpdateWorkOrderPartDto,
) {
  return httpRequest<WorkOrderPart>(`/work-orders/${workOrderId}/parts/${partId}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteWorkOrderPartRequest(workOrderId: string, partId: string) {
  return httpRequest<{ success: boolean }>(`/work-orders/${workOrderId}/parts/${partId}`, {
    method: 'DELETE',
  })
}

export function reorderWorkOrderPartsRequest(workOrderId: string, payload: ReorderWorkOrderPartsDto) {
  return httpRequest<{ success: boolean }>(`/work-orders/${workOrderId}/parts/reorder`, {
    method: 'PATCH',
    body: payload,
  })
}
