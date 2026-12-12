import { z } from 'zod'
import { WORK_ORDER_LIMITS as L } from '@/features/workOrders/model/limits'
import { buildConsentSignaturePayload } from '@/features/workOrders/lib/work-order-consent'
import { normalizePlannedServices, validatePlannedServices, type PlannedServiceDraft } from '@/features/workOrderServices/lib/planned-services'
import '@/shared/forms/zod-es'

/** Todo lo que edita el formulario de nueva OT. `jobs` lo pinta un editor controlado. */
export const createWorkOrderFormSchema = z
  .object({
    title: z.string().max(L.title),
    customerId: z.string(),
    vehicleId: z.string(),
    customerContactName: z.string().max(L.customerContactName),
    customerContactPhone: z.string().max(L.customerContactPhone),
    vehiclePlateText: z.string().max(L.vehiclePlateText),
    vehicleBrandText: z.string().max(L.vehicleBrandText),
    vehicleModelText: z.string().max(L.vehicleModelText),
    km: z.string().refine((value) => {
      if (value.trim() === '') return true
      const number = Number(value)
      return Number.isInteger(number) && number >= 0
    }, 'Introduce un número entero igual o mayor que 0'),
    fuelLevel: z.number().nullable(),
    notes: z.string().max(L.notes),
    jobs: z.array(z.custom<PlannedServiceDraft>()),
    signerName: z.string().max(L.consentSignerName),
    signatureImageDataUrl: z.string().nullable(),
  })
  .superRefine((values, ctx) => {
    const jobErrors = validatePlannedServices(values.jobs)
    values.jobs.forEach((job, index) => {
      const errors = jobErrors[job.rowId]
      if (errors?.name) ctx.addIssue({ code: 'custom', path: ['jobs', index, 'name'], message: errors.name })
      else if (job.name.length > L.jobName)
        ctx.addIssue({ code: 'custom', path: ['jobs', index, 'name'], message: `Máximo ${L.jobName} caracteres` })
      if (errors?.duration) ctx.addIssue({ code: 'custom', path: ['jobs', index, 'duration'], message: errors.duration })
      if (job.description.length > L.jobDescription)
        ctx.addIssue({ code: 'custom', path: ['jobs', index, 'description'], message: `Máximo ${L.jobDescription} caracteres` })
    })
  })

export type CreateWorkOrderFormValues = z.infer<typeof createWorkOrderFormSchema>

export function createWorkOrderFormDefaults(): CreateWorkOrderFormValues {
  return {
    title: '',
    customerId: '',
    vehicleId: '',
    customerContactName: '',
    customerContactPhone: '',
    vehiclePlateText: '',
    vehicleBrandText: '',
    vehicleModelText: '',
    km: '',
    fuelLevel: null,
    notes: '',
    jobs: [],
    signerName: '',
    signatureImageDataUrl: null,
  }
}

/** Rutas del DTO que el formulario nombra distinto (`services.i.*` → `jobs.i.*`, firma → `signerName`). */
export function mapCreateWorkOrderServerPath(path: string): string | null | undefined {
  const service = /^services\.(\d+)\.(\w+)$/.exec(path)
  if (service) {
    if (service[2] === 'name' || service[2] === 'description') return `jobs.${service[1]}.${service[2]}`
    if (service[2] === 'estimatedMinutes') return `jobs.${service[1]}.duration`
    return null
  }
  if (path === 'consentSignature.signerName') return 'signerName'
  if (path.startsWith('consentSignature.')) return null
  return undefined
}

/** Cuerpo para el servidor: textos recortados y vacíos omitidos; los datos temporales solo si no hay cliente o vehículo elegido. */
export function buildCreateWorkOrderPayload(data: CreateWorkOrderFormValues) {
  const normalizedServices = normalizePlannedServices(data.jobs)
  return {
    title: data.title.trim() || undefined,
    customerId: data.customerId || undefined,
    vehicleId: data.vehicleId || undefined,
    customerContactName: data.customerId ? undefined : data.customerContactName.trim() || undefined,
    customerContactPhone: data.customerId ? undefined : data.customerContactPhone.trim() || undefined,
    vehiclePlateText: data.vehicleId ? undefined : data.vehiclePlateText.trim() || undefined,
    vehicleBrandText: data.vehicleId ? undefined : data.vehicleBrandText.trim() || undefined,
    vehicleModelText: data.vehicleId ? undefined : data.vehicleModelText.trim() || undefined,
    km: data.km ? Number(data.km) : undefined,
    fuelLevel: data.fuelLevel ?? undefined,
    notes: data.notes.trim() || undefined,
    services:
      normalizedServices.length > 0
        ? normalizedServices.map((service) => ({
            name: service.name,
            description: service.description,
            estimatedMinutes: service.durationMinutes,
          }))
        : undefined,
    consentSignature: buildConsentSignaturePayload(data.signatureImageDataUrl, data.signerName),
  }
}
