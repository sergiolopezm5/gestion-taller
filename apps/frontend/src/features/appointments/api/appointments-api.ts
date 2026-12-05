import { httpRequest } from '@/shared/api/http-client'
import type { WriteWarnings } from '@/features/planning/model/types'
import type {
  Appointment,
  AppointmentStatus,
  CreateAppointmentDto,
  ReceiveVehicleDto,
  UpdateAppointmentDto,
} from '@/features/appointments/model/types'

export function getAppointmentsRequest(params: { from: string; to: string }) {
  const search = new URLSearchParams({ from: params.from, to: params.to })
  return httpRequest<Appointment[]>(`/appointments?${search.toString()}`)
}

export function getAppointmentRequest(id: string) {
  return httpRequest<Appointment>(`/appointments/${id}`)
}

export function createAppointmentRequest(payload: CreateAppointmentDto) {
  return httpRequest<Appointment & WriteWarnings>('/appointments', { method: 'POST', body: payload })
}

export function updateAppointmentRequest(id: string, payload: UpdateAppointmentDto) {
  return httpRequest<Appointment & WriteWarnings>(`/appointments/${id}`, { method: 'PATCH', body: payload })
}

export function setAppointmentStatusRequest(id: string, status: AppointmentStatus) {
  return httpRequest<Appointment>(`/appointments/${id}/status`, { method: 'PATCH', body: { status } })
}

export function deleteAppointmentRequest(id: string) {
  return httpRequest<{ success: true }>(`/appointments/${id}`, { method: 'DELETE' })
}

/** Recibir el vehículo: crea la OT (o reabre la de continuación) con sus slots. */
export function receiveAppointmentVehicleRequest(id: string, payload: ReceiveVehicleDto = {}) {
  return httpRequest<Appointment>(`/appointments/${id}/receive`, { method: 'POST', body: payload })
}

/** @deprecated usar receiveAppointmentVehicleRequest */
export const convertAppointmentToWorkOrderRequest = receiveAppointmentVehicleRequest
