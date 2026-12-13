import { z } from 'zod'
import { validateVisits, type VisitDraft } from '@/features/planning/lib/visits'
import { validatePlannedServices, type PlannedServiceDraft } from '@/features/workOrderServices/lib/planned-services'
import '@/shared/forms/zod-es'

/** Límites de la cita: mismos que el `@MaxLength` de `CreateAppointmentDto` y sus trabajos. */
export const APPOINTMENT_LIMITS = {
  notes: 2000,
  jobName: 200,
  jobDescription: 2000,
} as const

/** Todo lo que edita el formulario de cita. `jobs` y `visits` los pintan editores controlados. */
export type AppointmentFormValues = {
  customerId: string
  vehicleId: string
  customerContactName: string
  customerContactPhone: string
  vehiclePlateText: string
  vehicleBrandText: string
  vehicleModelText: string
  notes: string
  jobs: PlannedServiceDraft[]
  visits: VisitDraft[]
}

/**
 * Reglas de la cita. `jobs` y `visits` se validan con las mismas funciones que usan la OT y los
 * diálogos de visitas, y cada error va a su ruta: `jobs.N.name`, `jobs.N.duration`, `visits.N`
 * y `vehicleId` (vehículo o matrícula temporal).
 */
export const appointmentFormSchema = z
  .object({
    customerId: z.string(),
    vehicleId: z.string(),
    customerContactName: z.string(),
    customerContactPhone: z.string(),
    vehiclePlateText: z.string(),
    vehicleBrandText: z.string(),
    vehicleModelText: z.string(),
    notes: z.string().max(APPOINTMENT_LIMITS.notes),
    jobs: z.array(z.custom<PlannedServiceDraft>()),
    visits: z.array(z.custom<VisitDraft>()),
  })
  .superRefine((values, ctx) => {
    if (!values.vehicleId && !values.vehiclePlateText.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['vehicleId'],
        message: 'Selecciona un vehículo o indica una matrícula temporal.',
      })
    }

    const jobErrors = validatePlannedServices(values.jobs)
    values.jobs.forEach((job, index) => {
      const errors = jobErrors[job.rowId]
      if (errors?.name) ctx.addIssue({ code: 'custom', path: ['jobs', index, 'name'], message: errors.name })
      else if (job.name.length > APPOINTMENT_LIMITS.jobName)
        ctx.addIssue({ code: 'custom', path: ['jobs', index, 'name'], message: `Máximo ${APPOINTMENT_LIMITS.jobName} caracteres` })
      if (errors?.duration) ctx.addIssue({ code: 'custom', path: ['jobs', index, 'duration'], message: errors.duration })
      if (job.description.length > APPOINTMENT_LIMITS.jobDescription)
        ctx.addIssue({
          code: 'custom',
          path: ['jobs', index, 'description'],
          message: `Máximo ${APPOINTMENT_LIMITS.jobDescription} caracteres`,
        })
    })

    const visitErrors = validateVisits(values.visits, { requireDated: true })
    values.visits.forEach((visit, index) => {
      const message = visitErrors[visit.key]
      if (message) ctx.addIssue({ code: 'custom', path: ['visits', index], message })
    })
  })
