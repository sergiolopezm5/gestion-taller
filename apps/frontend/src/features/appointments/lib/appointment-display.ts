import type { Appointment, AppointmentJobInput } from '@/features/appointments/model/types'

type AppointmentJobLike = Pick<AppointmentJobInput, 'name'>

export function getAppointmentDisplayTitle(appointment: Appointment) {
  const jobs = appointment.jobs ?? []
  if (jobs.length === 0) return appointment.title
  return buildAppointmentTitle(jobs)
}

/** Límite del título de una cita y de la etiqueta de su primera visita (D-363). */
export const APPOINTMENT_TITLE_MAX = 200

function truncate(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** «N servicios: A, B…», recortado con «…» para no pasar nunca de 200 caracteres. */
export function buildAppointmentTitle(jobs: AppointmentJobLike[]) {
  const validNames = jobs.map((job) => job.name.trim()).filter(Boolean)
  if (validNames.length === 0) return ''
  if (validNames.length === 1) return truncate(validNames[0], APPOINTMENT_TITLE_MAX)
  const preview = validNames.slice(0, 2).join(', ')
  return truncate(`${validNames.length} servicios: ${preview}${validNames.length > 2 ? '…' : ''}`, APPOINTMENT_TITLE_MAX)
}

export function sumAppointmentJobMinutes(jobs: Pick<AppointmentJobInput, 'durationMinutes'>[]) {
  return jobs.reduce((sum, job) => sum + Math.max(0, job.durationMinutes || 0), 0)
}
