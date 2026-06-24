import { httpRequest } from '@/shared/api/http-client'
import type {
  Appointment,
  ConvertAppointmentToWorkOrderDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from '@/features/appointments/model/types'

export function getAppointmentsRequest(params: { from: string; to: string }) {
  const search = new URLSearchParams({ from: params.from, to: params.to })
  return httpRequest<Appointment[]>(`/appointments?${search.toString()}`)
}

export function createAppointmentRequest(payload: CreateAppointmentDto) {
  return httpRequest<Appointment>('/appointments', {
    method: 'POST',
    body: payload,
  })
}

export function updateAppointmentRequest(id: string, payload: UpdateAppointmentDto) {
  return httpRequest<Appointment>(`/appointments/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteAppointmentRequest(id: string) {
  return httpRequest<{ success: true }>(`/appointments/${id}`, {
    method: 'DELETE',
  })
}

export function convertAppointmentToWorkOrderRequest(
  id: string,
  payload: ConvertAppointmentToWorkOrderDto = {},
) {
  return httpRequest<Appointment>(`/appointments/${id}/convert-to-work-order`, {
    method: 'POST',
    body: payload,
  })
}
