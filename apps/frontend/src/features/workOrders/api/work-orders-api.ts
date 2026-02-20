import { httpRequest } from '@/shared/api/http-client'
import type {
  CreateWorkOrderDto,
  WorkOrderDetail,
  WorkOrderListItem,
  WorkOrderStatus,
} from '@/features/workOrders/model/types'

export function getWorkOrdersRequest(status?: WorkOrderStatus) {
  const params = status ? `?status=${encodeURIComponent(status)}` : ''
  return httpRequest<WorkOrderListItem[]>(`/work-orders${params}`)
}

export function getWorkOrderDetailRequest(id: string) {
  return httpRequest<WorkOrderDetail>(`/work-orders/${id}`)
}

export function createWorkOrderRequest(payload: CreateWorkOrderDto) {
  return httpRequest<WorkOrderListItem>('/work-orders', {
    method: 'POST',
    body: payload,
  })
}

export function updateWorkOrderStatusRequest(id: string, status: WorkOrderStatus) {
  return httpRequest<WorkOrderDetail>(`/work-orders/${id}/status`, {
    method: 'PATCH',
    body: { status },
  })
}
