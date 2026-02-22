import { httpRequest } from '@/shared/api/http-client'
import type {
  BulkUpsertSlotsDto,
  ScheduleAvailability,
  ScheduleResource,
  ScheduleSlot,
} from '@/features/schedule/model/types'

export function getScheduleResourcesRequest(type?: 'CAPACITY' | 'MECHANIC' | 'BAY') {
  const params = type ? `?type=${encodeURIComponent(type)}` : ''
  return httpRequest<ScheduleResource[]>(`/schedule/resources${params}`)
}

export function getScheduleSlotsRequest(params: {
  from: string
  to: string
  resourceId?: string
}) {
  const search = new URLSearchParams({
    from: params.from,
    to: params.to,
  })
  if (params.resourceId) search.set('resourceId', params.resourceId)
  return httpRequest<ScheduleSlot[]>(`/schedule/slots?${search.toString()}`)
}

export function getScheduleAvailabilityRequest(params: {
  date: string
  minutes: number
  preference?: 'AM' | 'PM' | 'ANY'
  resourceId?: string
}) {
  const search = new URLSearchParams({
    date: params.date,
    minutes: String(params.minutes),
  })
  if (params.preference) search.set('preference', params.preference)
  if (params.resourceId) search.set('resourceId', params.resourceId)
  return httpRequest<ScheduleAvailability>(`/schedule/availability?${search.toString()}`)
}

export function bulkUpsertScheduleSlotsRequest(payload: BulkUpsertSlotsDto) {
  return httpRequest<{
    resourceId: string
    created: number
    updated: number
    totalGenerated: number
  }>('/schedule/slots/bulk', {
    method: 'PUT',
    body: payload,
  })
}

