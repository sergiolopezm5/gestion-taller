import { httpRequest } from '@/shared/api/http-client'
import type {
  ForceDeletableDocumentType,
  MaintenanceSummary,
  PurgeDataPayload,
  PurgeDataResult,
  WorkOrderDeletionImpact,
} from '@/features/maintenance/model/types'

export function getMaintenanceSummaryRequest() {
  return httpRequest<MaintenanceSummary>('/maintenance/summary')
}

export function purgeDataRequest(payload: PurgeDataPayload) {
  return httpRequest<PurgeDataResult>('/maintenance/purge', { method: 'POST', body: payload })
}

export function getWorkOrderDeletionImpactRequest(workOrderId: string) {
  return httpRequest<WorkOrderDeletionImpact>(`/maintenance/work-orders/${workOrderId}/impact`)
}

export function forceDeleteWorkOrderRequest(workOrderId: string, deleteDocuments: boolean) {
  return httpRequest<{ success: true; deletedDocuments: number }>(
    `/maintenance/work-orders/${workOrderId}/force-delete`,
    { method: 'POST', body: { deleteDocuments } },
  )
}

export function forceDeleteDocumentRequest(type: ForceDeletableDocumentType, id: string) {
  return httpRequest<{ id: string; deleted: true }>(`/maintenance/documents/${type}/${id}/force-delete`, {
    method: 'POST',
  })
}
