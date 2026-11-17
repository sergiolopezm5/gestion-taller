import { httpRequest } from '@/shared/api/http-client'
import type {
  AgendaEvent,
  CreateAgendaEventDto,
  UnifiedAgendaItem,
  UpdateAgendaEventDto,
} from '@/features/agenda/model/types'

export function getAgendaEventsRequest(params: { from: string; to: string }) {
  const search = new URLSearchParams({ from: params.from, to: params.to })
  return httpRequest<UnifiedAgendaItem[]>(`/agenda/events?${search.toString()}`)
}

export function createAgendaEventRequest(payload: CreateAgendaEventDto) {
  return httpRequest<AgendaEvent>('/agenda/events', {
    method: 'POST',
    body: payload,
  })
}

export function updateAgendaEventRequest(id: string, payload: UpdateAgendaEventDto) {
  return httpRequest<AgendaEvent>(`/agenda/events/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function updateAgendaEventMetadataRequest(id: string, payload: UpdateAgendaEventDto) {
  return httpRequest<AgendaEvent>(`/agenda/events/${id}/metadata`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteAgendaEventRequest(id: string) {
  return httpRequest<{ success: true }>(`/agenda/events/${id}`, {
    method: 'DELETE',
  })
}
