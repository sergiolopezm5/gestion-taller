import { httpRequest } from '@/shared/api/http-client'
import type {
  Bay,
  BayType,
  CapacityDaysResponse,
  CapacityResources,
  CreateWorkSlotDto,
  DayPlan,
  DayPlanParams,
  PlacementCheckItem,
  PlacementCheckResult,
  SlotSyncItem,
  SuggestionsResponse,
  SuggestParams,
  UpdateWorkSlotDto,
  WorkSlot,
  WorkSlotBacklog,
  WorkSlotWaitingReason,
} from '@/features/planning/model/types'

export function getCapacityResourcesRequest() {
  return httpRequest<CapacityResources>('/capacity/resources')
}

export function getCapacityDaysRequest(from: string, to: string) {
  return httpRequest<CapacityDaysResponse>(`/capacity/days?from=${from}&to=${to}`)
}

export function getSlotSuggestionsRequest(params: SuggestParams) {
  const query = new URLSearchParams({ durationMinutes: String(Math.round(params.durationMinutes)) })
  if (params.fromDate) query.set('fromDate', params.fromDate)
  if (params.mechanicId) query.set('mechanicId', params.mechanicId)
  if (params.requiresBay) query.set('requiresBay', 'true')
  if (params.preference && params.preference !== 'ANY') query.set('preference', params.preference)
  if (params.limit) query.set('limit', String(params.limit))
  if (params.horizonDays) query.set('horizonDays', String(params.horizonDays))
  if (params.excludeSlotIds?.length) query.set('excludeSlotIds', params.excludeSlotIds.join(','))
  return httpRequest<SuggestionsResponse>(`/capacity/suggestions?${query.toString()}`)
}

export function getDayPlanRequest(params: DayPlanParams) {
  const query = new URLSearchParams({ date: params.date })
  if (params.durationMinutes && params.durationMinutes >= 5) query.set('durationMinutes', String(Math.round(params.durationMinutes)))
  if (params.requiresBay) query.set('requiresBay', 'true')
  if (params.mechanicId) query.set('mechanicId', params.mechanicId)
  if (params.bayId) query.set('bayId', params.bayId)
  if (params.excludeSlotIds?.length) query.set('excludeSlotIds', params.excludeSlotIds.join(','))
  return httpRequest<DayPlan>(`/capacity/day-plan?${query.toString()}`)
}

export function checkPlacementsRequest(items: PlacementCheckItem[], excludeSlotIds?: string[]) {
  return httpRequest<PlacementCheckResult>('/capacity/check-placements', {
    method: 'POST',
    body: { items, ...(excludeSlotIds?.length ? { excludeSlotIds } : {}) },
  })
}

export function syncWorkOrderSlotsRequest(workOrderId: string, slots: SlotSyncItem[]) {
  return httpRequest<{ slots: WorkSlot[]; warnings: string[]; conflicts: Record<string, unknown> }>(
    `/work-orders/${workOrderId}/slots`,
    { method: 'PUT', body: { slots } },
  )
}

export function getBaysRequest() {
  return httpRequest<Bay[]>('/bays')
}

export function createBayRequest(payload: { name: string; type?: BayType }) {
  return httpRequest<Bay>('/bays', { method: 'POST', body: payload })
}

export function updateBayRequest(id: string, payload: Partial<Pick<Bay, 'name' | 'type' | 'isActive' | 'position'>>) {
  return httpRequest<Bay>(`/bays/${id}`, { method: 'PATCH', body: payload })
}

export function getWorkSlotsRequest(from: string, to: string) {
  return httpRequest<WorkSlot[]>(`/work-slots?from=${from}&to=${to}`)
}

export function getWorkSlotBacklogRequest() {
  return httpRequest<WorkSlotBacklog>('/work-slots/backlog')
}

export function getWorkOrderSlotsRequest(workOrderId: string) {
  return httpRequest<WorkSlot[]>(`/work-orders/${workOrderId}/slots`)
}

export function createWorkSlotRequest(payload: CreateWorkSlotDto) {
  return httpRequest<WorkSlot>('/work-slots', { method: 'POST', body: payload })
}

export function updateWorkSlotRequest(id: string, payload: UpdateWorkSlotDto) {
  return httpRequest<WorkSlot>(`/work-slots/${id}`, { method: 'PATCH', body: payload })
}

/** Busca hueco para la visita (en su día si no tiene hora). 409 si no cabe. */
export function autoPlaceWorkSlotRequest(id: string) {
  return httpRequest<WorkSlot>(`/work-slots/${id}/auto-place`, { method: 'POST', body: {} })
}

export function unscheduleWorkSlotRequest(id: string, waitingReason?: WorkSlotWaitingReason) {
  return httpRequest<WorkSlot>(`/work-slots/${id}/unschedule`, {
    method: 'POST',
    body: waitingReason ? { waitingReason } : {},
  })
}

export function deleteWorkSlotRequest(id: string) {
  return httpRequest<{ success: true }>(`/work-slots/${id}`, { method: 'DELETE' })
}
