import { httpRequest } from '@/shared/api/http-client'
import type {
  UpdateWorkflowCardPrefsDto,
  UpdateWorkflowCardTagsDto,
  UpdateWorkflowColumnDto,
  UpdateWorkflowUiPrefsDto,
  WorkflowBoardResponse,
  WorkflowCardPrefs,
  WorkflowColumn,
  WorkflowFilters,
  WorkflowViewMode,
} from '@/features/workflow/model/types'

export function getWorkflowColumnsRequest() {
  return httpRequest<WorkflowColumn[]>('/work-orders/workflow/columns')
}

export function updateWorkflowColumnRequest(id: string, payload: UpdateWorkflowColumnDto) {
  return httpRequest<WorkflowColumn>(`/work-orders/workflow/columns/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function reorderWorkflowColumnsRequest(columnIds: string[]) {
  return httpRequest<WorkflowColumn[]>('/work-orders/workflow/columns/order', {
    method: 'PUT',
    body: { columnIds },
  })
}

export function workflowFiltersToQuery(filters: WorkflowFilters = {}) {
  const query = new URLSearchParams()
  if (filters.search?.trim()) query.set('search', filters.search.trim())
  if (filters.priority?.length) query.set('priority', filters.priority.join(','))
  if (filters.mechanicId) query.set('mechanicId', filters.mechanicId)
  if (filters.tag) query.set('tag', filters.tag)
  if (filters.onSite) query.set('onSite', 'true')
  if (filters.overdue) query.set('overdue', 'true')
  return query.toString()
}

export function getWorkflowBoardRequest(filters?: WorkflowFilters) {
  const qs = workflowFiltersToQuery(filters)
  return httpRequest<WorkflowBoardResponse>(`/work-orders/workflow/board${qs ? `?${qs}` : ''}`)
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
  return httpRequest<WorkflowCardPrefs>('/users/me/work-order-card-prefs/reset', { method: 'POST' })
}

export function updateWorkflowUiPrefsRequest(payload: UpdateWorkflowUiPrefsDto) {
  return httpRequest<{
    workflowViewMode: WorkflowViewMode
    workflowListVisibleColumns: string[]
    updatedAt: string | null
  }>('/users/me/work-order-card-prefs/workflow-ui', {
    method: 'PUT',
    body: payload,
  })
}
