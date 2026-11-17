import { httpRequest } from '@/shared/api/http-client'
import type { Shelf, ShelfAssignment, ShelfKitStatus } from '@/features/shelves/model/types'

export function getShelvesRequest(availableOnly = false) {
  return httpRequest<Shelf[]>(`/shelves${availableOnly ? '?available=true' : ''}`)
}

export function createShelfRequest(code: string) {
  return httpRequest<Shelf>('/shelves', { method: 'POST', body: { code } })
}

export function updateShelfRequest(id: string, payload: { code?: string; isActive?: boolean }) {
  return httpRequest<Shelf>(`/shelves/${id}`, { method: 'PATCH', body: payload })
}

export async function getWorkOrderShelfRequest(workOrderId: string): Promise<ShelfAssignment | null> {
  // Sin estantería el backend responde vacío (httpRequest lo convierte en {}).
  const assignment = await httpRequest<Partial<ShelfAssignment> | null>(`/work-orders/${workOrderId}/shelf`)
  return assignment?.id && assignment.stagingSlot ? (assignment as ShelfAssignment) : null
}

export function assignWorkOrderShelfRequest(
  workOrderId: string,
  /** `force`: si otra OT la tiene, se le quita. */
  payload: { stagingSlotId: string; kitStatus?: ShelfKitStatus; force?: boolean },
) {
  return httpRequest<ShelfAssignment>(`/work-orders/${workOrderId}/shelf`, { method: 'POST', body: payload })
}

export function updateWorkOrderShelfRequest(
  workOrderId: string,
  payload: { kitStatus?: ShelfKitStatus; needsReview?: boolean },
) {
  return httpRequest<ShelfAssignment>(`/work-orders/${workOrderId}/shelf`, { method: 'PATCH', body: payload })
}

export function releaseWorkOrderShelfRequest(workOrderId: string) {
  return httpRequest<{ id: string; releasedAt: string }>(`/work-orders/${workOrderId}/shelf`, { method: 'DELETE' })
}
