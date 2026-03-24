import { httpRequest } from '@/shared/api/http-client'
import type { WorkOrderInspection, WorkOrderInspectionSummary } from '@/features/workOrderInspections/model/types'
import type { UpdateWorkOrderInspectionDto, UpdateWorkOrderInspectionItemDto } from '@/features/workOrderInspections/model/types'

export function getWorkOrderInspectionsRequest(workOrderId: string) {
  return httpRequest<WorkOrderInspection[]>(`/work-orders/${workOrderId}/inspections`)
}

export function applyInspectionTemplateToWorkOrderRequest(workOrderId: string, templateId: string) {
  return httpRequest<WorkOrderInspection>(`/work-orders/${workOrderId}/inspections/from-template`, {
    method: 'POST',
    body: { templateId },
  })
}

export function applyInspectionTemplateToServiceRequest(
  workOrderId: string,
  serviceId: string,
  templateId: string,
) {
  return httpRequest<WorkOrderInspection>(
    `/work-orders/${workOrderId}/services/${serviceId}/inspections/from-template`,
    {
      method: 'POST',
      body: { templateId },
    },
  )
}

export function deleteWorkOrderInspectionRequest(workOrderId: string, inspectionId: string) {
  return httpRequest<{ success: boolean }>(
    `/work-orders/${workOrderId}/inspections/${inspectionId}`,
    {
      method: 'DELETE',
    },
  )
}

export function unlinkServiceInspectionRequest(
  workOrderId: string,
  serviceId: string,
  inspectionId: string,
) {
  return httpRequest<{ success: boolean }>(
    `/work-orders/${workOrderId}/services/${serviceId}/inspections/${inspectionId}`,
    {
      method: 'DELETE',
    },
  )
}

export function updateWorkOrderInspectionRequest(
  workOrderId: string,
  inspectionId: string,
  payload: UpdateWorkOrderInspectionDto,
) {
  return httpRequest<WorkOrderInspection>(
    `/work-orders/${workOrderId}/inspections/${inspectionId}`,
    {
      method: 'PATCH',
      body: payload,
    },
  )
}

export function updateWorkOrderInspectionItemRequest(
  workOrderId: string,
  inspectionId: string,
  itemId: string,
  payload: UpdateWorkOrderInspectionItemDto,
) {
  return httpRequest<WorkOrderInspection>(
    `/work-orders/${workOrderId}/inspections/${inspectionId}/items/${itemId}`,
    {
      method: 'PATCH',
      body: payload,
    },
  )
}

export function resetWorkOrderInspectionItemRequest(
  workOrderId: string,
  inspectionId: string,
  itemId: string,
) {
  return httpRequest<WorkOrderInspection>(
    `/work-orders/${workOrderId}/inspections/${inspectionId}/items/${itemId}/reset`,
    {
      method: 'POST',
    },
  )
}

export function completeWorkOrderInspectionRequest(workOrderId: string, inspectionId: string) {
  return httpRequest<WorkOrderInspection>(
    `/work-orders/${workOrderId}/inspections/${inspectionId}/complete`,
    {
      method: 'POST',
    },
  )
}

export function uncompleteWorkOrderInspectionRequest(workOrderId: string, inspectionId: string) {
  return httpRequest<WorkOrderInspection>(
    `/work-orders/${workOrderId}/inspections/${inspectionId}/uncomplete`,
    {
      method: 'POST',
    },
  )
}

export function getWorkOrderInspectionSummaryRequest(workOrderId: string, inspectionId: string) {
  return httpRequest<WorkOrderInspectionSummary>(
    `/work-orders/${workOrderId}/inspections/${inspectionId}/summary`,
  )
}
