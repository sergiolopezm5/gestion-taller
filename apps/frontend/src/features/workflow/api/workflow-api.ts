import { httpRequest } from '@/shared/api/http-client'
import type {
  CreateWorkflowColumnDto,
  MoveWorkflowCardDto,
  UpdateWorkflowColumnDto,
  UpdateWorkflowCardPrefsDto,
  UpdateWorkflowCardTagsDto,
  UpdateWorkflowUiPrefsDto,
  WorkflowBoardResponse,
  WorkflowCardPrefs,
  WorkflowColumn,
} from '@/features/workflow/model/types'

export function getWorkflowColumnsRequest() {
  return httpRequest<WorkflowColumn[]>('/work-orders/workflow/columns')
}

export function createWorkflowColumnRequest(payload: CreateWorkflowColumnDto) {
  return httpRequest<WorkflowColumn>('/work-orders/workflow/columns', {
    method: 'POST',
    body: payload,
  })
}

export function updateWorkflowColumnRequest(id: string, payload: UpdateWorkflowColumnDto) {
  return httpRequest<WorkflowColumn>(`/work-orders/workflow/columns/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteWorkflowColumnRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/work-orders/workflow/columns/${id}`, {
    method: 'DELETE',
  })
}

export function getWorkflowBoardRequest(search?: string) {
  const params = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''
  return httpRequest<WorkflowBoardResponse>(`/work-orders/workflow/board${params}`)
}

export function moveWorkflowCardRequest(payload: MoveWorkflowCardDto) {
  return httpRequest<{ success: boolean; changed?: boolean }>('/work-orders/workflow/move', {
    method: 'POST',
    body: payload,
  })
}

export function updateWorkflowCardTagsRequest(workOrderId: string, payload: UpdateWorkflowCardTagsDto) {
  return httpRequest<{ id: string; tags: string[]; tagColors?: Record<string, string> }>(`/work-orders/${workOrderId}/tags`, {
    method: 'PATCH',
    body: payload,
  })
}

export function getWorkflowCardPrefsRequest() {
  return httpRequest<WorkflowCardPrefs>('/users/me/work-order-card-prefs')
}

export function updateWorkflowCardPrefsRequest(payload: UpdateWorkflowCardPrefsDto) {
  return httpRequest<WorkflowCardPrefs>('/users/me/work-order-card-prefs', {
    method: 'PUT',
    body: payload,
  })
}

export function resetWorkflowCardPrefsRequest() {
  return httpRequest<WorkflowCardPrefs>('/users/me/work-order-card-prefs/reset', {
    method: 'POST',
  })
}

export function updateWorkflowUiPrefsRequest(payload: UpdateWorkflowUiPrefsDto) {
  return httpRequest<{
    workflowViewMode: 'COLUMNS' | 'LIST'
    workflowListVisibleColumns: string[]
    updatedAt: string | null
  }>('/users/me/work-order-card-prefs/workflow-ui', {
    method: 'PUT',
    body: payload,
  })
}

export function resetWorkflowUiPrefsRequest() {
  return httpRequest<{
    workflowViewMode: 'COLUMNS' | 'LIST'
    workflowListVisibleColumns: string[]
    updatedAt: string | null
  }>('/users/me/work-order-card-prefs/workflow-ui/reset', {
    method: 'POST',
  })
}
