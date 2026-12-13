import { httpRequest } from '@/shared/api/http-client'
import type {
  ApplyServiceTemplateDto,
  CreateWorkOrderLaborDto,
  CreateWorkOrderServiceDto,
  CreateWorkOrderServiceLaborDto,
  ReorderWorkOrderLaborsDto,
  UpdateWorkOrderServiceDto,
  UpdateWorkOrderLaborDto,
  UpdateWorkOrderServiceLaborDto,
  WorkOrderService,
  WorkOrderServiceLabor,
  ReorderWorkOrderServiceLaborsDto,
  ReorderWorkOrderServicesDto,
  SaveServiceAsTemplateDto,
} from '@/features/workOrderServices/model/types'

export function getWorkOrderServicesRequest(workOrderId: string) {
  return httpRequest<WorkOrderService[]>(`/work-orders/${workOrderId}/services`)
}

export function getWorkOrderLaborsRequest(workOrderId: string) {
  return httpRequest<WorkOrderServiceLabor[]>(`/work-orders/${workOrderId}/labors`)
}

export function createWorkOrderServiceRequest(workOrderId: string, payload: CreateWorkOrderServiceDto) {
  return httpRequest<WorkOrderService>(`/work-orders/${workOrderId}/services`, {
    method: 'POST',
    body: payload,
  })
}

export function applyServiceTemplateRequest(
  workOrderId: string,
  payload: ApplyServiceTemplateDto,
) {
  return httpRequest<{ serviceId: string }>(`/work-orders/${workOrderId}/services/from-template`, {
    method: 'POST',
    body: payload,
  })
}

export function updateWorkOrderServiceRequest(
  workOrderId: string,
  serviceId: string,
  payload: UpdateWorkOrderServiceDto,
) {
  return httpRequest<WorkOrderService>(`/work-orders/${workOrderId}/services/${serviceId}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function reorderWorkOrderServicesRequest(
  workOrderId: string,
  payload: ReorderWorkOrderServicesDto,
) {
  return httpRequest<{ success: boolean }>(`/work-orders/${workOrderId}/services/reorder`, {
    method: 'PATCH',
    body: payload,
  })
}

export type MoveLinesTo = 'default' | 'general'

/** `moveLinesTo`: adónde van las líneas del servicio (por defecto, al principal). */
export function deleteWorkOrderServiceRequest(
  workOrderId: string,
  serviceId: string,
  moveLinesTo?: MoveLinesTo,
) {
  const query = moveLinesTo ? `?moveLinesTo=${moveLinesTo}` : ''
  return httpRequest<{ success: boolean }>(`/work-orders/${workOrderId}/services/${serviceId}${query}`, {
    method: 'DELETE',
  })
}

export function saveServiceAsTemplateRequest(
  workOrderId: string,
  serviceId: string,
  payload: SaveServiceAsTemplateDto,
) {
  return httpRequest<{ templateId: string }>(
    `/work-orders/${workOrderId}/services/${serviceId}/save-as-template`,
    {
      method: 'POST',
      body: payload,
    },
  )
}

export function getWorkOrderServiceLaborsRequest(workOrderId: string, serviceId: string) {
  return httpRequest<WorkOrderServiceLabor[]>(`/work-orders/${workOrderId}/services/${serviceId}/labors`)
}

export function createWorkOrderServiceLaborRequest(
  workOrderId: string,
  serviceId: string,
  payload: CreateWorkOrderServiceLaborDto,
) {
  return httpRequest<WorkOrderServiceLabor>(`/work-orders/${workOrderId}/services/${serviceId}/labors`, {
    method: 'POST',
    body: payload,
  })
}

export function createWorkOrderLaborRequest(
  workOrderId: string,
  payload: CreateWorkOrderLaborDto,
) {
  return httpRequest<WorkOrderServiceLabor>(`/work-orders/${workOrderId}/labors`, {
    method: 'POST',
    body: payload,
  })
}

export function updateWorkOrderServiceLaborRequest(
  workOrderId: string,
  serviceId: string,
  laborId: string,
  payload: UpdateWorkOrderServiceLaborDto,
) {
  return httpRequest<WorkOrderServiceLabor>(
    `/work-orders/${workOrderId}/services/${serviceId}/labors/${laborId}`,
    {
      method: 'PATCH',
      body: payload,
    },
  )
}

export function updateWorkOrderLaborRequest(
  workOrderId: string,
  laborId: string,
  payload: UpdateWorkOrderLaborDto,
) {
  return httpRequest<WorkOrderServiceLabor>(`/work-orders/${workOrderId}/labors/${laborId}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteWorkOrderServiceLaborRequest(workOrderId: string, serviceId: string, laborId: string) {
  return httpRequest<{ success: boolean }>(
    `/work-orders/${workOrderId}/services/${serviceId}/labors/${laborId}`,
    {
      method: 'DELETE',
    },
  )
}

export function deleteWorkOrderLaborRequest(workOrderId: string, laborId: string) {
  return httpRequest<{ success: boolean }>(`/work-orders/${workOrderId}/labors/${laborId}`, {
    method: 'DELETE',
  })
}

export function reorderWorkOrderServiceLaborsRequest(
  workOrderId: string,
  serviceId: string,
  payload: ReorderWorkOrderServiceLaborsDto,
) {
  return httpRequest<{ success: boolean }>(
    `/work-orders/${workOrderId}/services/${serviceId}/labors/reorder`,
    {
      method: 'PATCH',
      body: payload,
    },
  )
}

export function reorderWorkOrderLaborsRequest(
  workOrderId: string,
  payload: ReorderWorkOrderLaborsDto,
) {
  return httpRequest<{ success: boolean }>(`/work-orders/${workOrderId}/labors/reorder`, {
    method: 'PATCH',
    body: payload,
  })
}
