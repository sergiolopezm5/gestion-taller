import { httpRequest } from '@/shared/api/http-client'
import type {
  ChangeWorkOrderStatusDto,
  CreateWorkOrderDto,
  UpdateWorkOrderDto,
  WorkOrderConsentSignatureDto,
  WorkOrderDetail,
  WorkOrderListItem,
  WorkOrderProcurementSummary,
  WorkOrderStatus,
  WorkOrderStatusHistoryEntry,
} from '@/features/workOrders/model/types'

export function getWorkOrdersRequest(status?: WorkOrderStatus) {
  return getWorkOrdersRequestWithSearch({ status })
}

export function getWorkOrdersRequestWithSearch(params?: {
  status?: WorkOrderStatus
  search?: string
  invoiced?: 'true' | 'false'
}) {
  const query = new URLSearchParams()
  if (params?.status) query.set('status', params.status)
  if (params?.search?.trim()) query.set('search', params.search.trim())
  if (params?.invoiced) query.set('invoiced', params.invoiced)

  const qs = query.toString()
  return httpRequest<WorkOrderListItem[]>(`/work-orders${qs ? `?${qs}` : ''}`)
}

export function getWorkOrderDetailRequest(id: string) {
  return httpRequest<WorkOrderDetail>(`/work-orders/${id}`)
}

export function getWorkOrderProcurementSummaryRequest(id: string) {
  return httpRequest<WorkOrderProcurementSummary>(`/work-orders/${id}/procurement-summary`)
}

export function createWorkOrderRequest(payload: CreateWorkOrderDto) {
  return httpRequest<WorkOrderListItem>('/work-orders', {
    method: 'POST',
    body: payload,
  })
}

export function updateWorkOrderRequest(id: string, payload: UpdateWorkOrderDto) {
  return httpRequest<WorkOrderDetail>(`/work-orders/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteWorkOrderRequest(id: string) {
  return httpRequest<{ success: true }>(`/work-orders/${id}`, {
    method: 'DELETE',
  })
}

export function updateWorkOrderStatusRequest(
  id: string,
  payload: WorkOrderStatus | ChangeWorkOrderStatusDto,
) {
  const body = typeof payload === 'string' ? { status: payload } : payload
  return httpRequest<WorkOrderDetail>(`/work-orders/${id}/status`, {
    method: 'PATCH',
    body,
  })
}

export function getWorkOrderStatusHistoryRequest(id: string) {
  return httpRequest<WorkOrderStatusHistoryEntry[]>(`/work-orders/${id}/status-history`)
}

export function checkInWorkOrderRequest(id: string) {
  return httpRequest<WorkOrderDetail>(`/work-orders/${id}/check-in`, { method: 'POST' })
}

export function checkOutWorkOrderRequest(id: string) {
  return httpRequest<WorkOrderDetail>(`/work-orders/${id}/check-out`, { method: 'POST' })
}

export function captureWorkOrderConsentRequest(id: string, payload: WorkOrderConsentSignatureDto) {
  return httpRequest<WorkOrderDetail>(`/work-orders/${id}/consent`, {
    method: 'PUT',
    body: payload,
  })
}

export function invoiceWorkOrderRequest(id: string) {
  return httpRequest<WorkOrderDetail>(`/work-orders/${id}/invoice`, {
    method: 'POST',
  })
}
