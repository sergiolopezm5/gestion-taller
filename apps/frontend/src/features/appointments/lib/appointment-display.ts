import type { Appointment, AppointmentJobInput } from '@/features/appointments/model/types'

type AppointmentJobLike = Pick<AppointmentJobInput, 'name'>

export function getAppointmentDisplayTitle(appointment: Appointment) {
  const jobs = appointment.jobs ?? []
  if (jobs.length === 0) return appointment.title
  return buildAppointmentTitle(jobs)
}

export function buildAppointmentTitle(jobs: AppointmentJobLike[]) {
  const validNames = jobs.map((job) => job.name.trim()).filter(Boolean)
  if (validNames.length === 0) return ''
  if (validNames.length === 1) return validNames[0]
  const preview = validNames.slice(0, 2).join(', ')
  return `${validNames.length} servicios: ${preview}${validNames.length > 2 ? '...' : ''}`
}

export function sumAppointmentJobMinutes(jobs: Pick<AppointmentJobInput, 'durationMinutes'>[]) {
  return jobs.reduce((sum, job) => sum + Math.max(0, job.durationMinutes || 0), 0)
}
