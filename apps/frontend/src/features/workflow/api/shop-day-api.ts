import { httpRequest } from '@/shared/api/http-client'
import type { WorkSlot } from '@/features/planning/model/types'
import type { Appointment } from '@/features/appointments/model/types'
import type { Organizer } from '@/features/workflow/model/organizer-types'
import type { AutoPlanResult, ShopDay } from '@/features/workflow/model/shop-day-types'

/** Sin fecha: el día de trabajo (hoy o, si hoy está cerrado, el próximo día abierto). */
export function getShopDayRequest(date: string | null) {
  return httpRequest<ShopDay>(`/shop-day?${date ? `date=${date}` : 'anchor=work'}`)
}

export function autoPlanRequest(payload: { date: string; apply: boolean; includeBacklog?: boolean }) {
  return httpRequest<AutoPlanResult>('/shop-day/auto-plan', { method: 'POST', body: payload })
}

export function setJobDoneRequest(workOrderId: string, serviceId: string, done: boolean) {
  return httpRequest<{ serviceId: string; done: boolean; allJobsDone: boolean }>(
    `/shop-day/work-orders/${workOrderId}/jobs/${serviceId}`,
    { method: 'PATCH', body: { done } },
  )
}

export function startWorkSlotRequest(id: string) {
  return httpRequest<WorkSlot>(`/work-slots/${id}/start`, { method: 'POST' })
}

export function pauseWorkSlotRequest(id: string) {
  return httpRequest<WorkSlot>(`/work-slots/${id}/pause`, { method: 'POST' })
}

export function completeWorkSlotRequest(id: string) {
  return httpRequest<WorkSlot & { isLastPending: boolean }>(`/work-slots/${id}/complete`, { method: 'POST' })
}

/** Organizador de Plan: coches del taller (con sus trabajos) y lo que está sin fecha. */
export function getOrganizerRequest() {
  return httpRequest<Organizer>('/shop-day/organizer')
}

/** "Separar por trabajos": una visita por cada trabajo. */
export function splitWorkSlotRequest(id: string) {
  return httpRequest<{ slots: WorkSlot[]; warnings: string[] }>(`/work-slots/${id}/split`, { method: 'POST' })
}

/** "En otra visita": pasar unos trabajos de la cita a una cita nueva, sin fecha. */
export function splitAppointmentJobsRequest(appointmentId: string, jobIds: string[]) {
  return httpRequest<Appointment>(`/appointments/${appointmentId}/split`, { method: 'POST', body: { jobIds } })
}
