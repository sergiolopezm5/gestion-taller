import { z } from 'zod'
import type { Appointment, ReceiveVehicleDto } from '@/features/appointments/model/types'
import { WORK_ORDER_LIMITS } from '@/features/workOrders/model/limits'
import type { WorkOrderPriority } from '@/features/workOrders/model/types'
import { buildConsentSignaturePayload } from '@/features/workOrders/lib/work-order-consent'
import { intString } from '@/shared/forms/number-fields'
import { fromDateTimeLocalValue } from '@/shared/lib/date-time'
import '@/shared/forms/zod-es'

/** Esquema del diálogo «Recibir vehículo»: mismas reglas que `ConvertAppointmentToWorkOrderDto`. */
export const receiveVehicleFormSchema = z.object({
  title: z.string().max(WORK_ORDER_LIMITS.title),
  customerId: z.string(),
  vehicleId: z.string(),
  km: intString({ min: 0 }),
  fuelLevel: z.number().nullable(),
  notes: z.string().max(WORK_ORDER_LIMITS.notes),
  promisedLocal: z.string(),
  priority: z.string(),
  signerName: z.string().max(WORK_ORDER_LIMITS.consentSignerName),
  /** Imagen de la firma (data URL); vacío si no se ha firmado. */
  signature: z.string(),
})

export type ReceiveVehicleFormValues = z.infer<typeof receiveVehicleFormSchema>

export function receiveVehicleDefaults(appointment?: Appointment): ReceiveVehicleFormValues {
  return {
    title: appointment?.title ?? '',
    customerId: appointment?.customerId ?? '',
    vehicleId: appointment?.vehicleId ?? '',
    km: '',
    fuelLevel: null,
    notes: '',
    promisedLocal: '',
    priority: 'NORMAL',
    signerName: appointment?.customer?.name ?? appointment?.customerContactName ?? '',
    signature: '',
  }
}

/** Cuerpo para el servidor. En una continuación (la cita ya tiene OT) no se envía el título. */
export function receiveVehiclePayload(values: ReceiveVehicleFormValues, isContinuation: boolean): ReceiveVehicleDto {
  return {
    ...(isContinuation ? {} : { title: values.title.trim() || null }),
    customerId: values.customerId || null,
    vehicleId: values.vehicleId || null,
    km: values.km.trim() ? Number(values.km) : null,
    fuelLevel: values.fuelLevel,
    notes: values.notes.trim() || null,
    consentSignature: buildConsentSignaturePayload(values.signature || null, values.signerName),
    priority: values.priority as WorkOrderPriority,
    promisedAt: values.promisedLocal ? fromDateTimeLocalValue(values.promisedLocal) : null,
  }
}

/** Ruta del DTO → campo del diálogo (`consentSignature.signerName` → `signerName`; el resto de la firma, al banner). */
export function mapReceiveServerPath(path: string): string | null | undefined {
  if (path === 'promisedAt') return 'promisedLocal'
  if (path === 'consentSignature.signerName') return 'signerName'
  if (path.startsWith('consentSignature')) return null
  return undefined
}
