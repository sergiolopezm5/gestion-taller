import type { SlotSyncItem, WorkSlot, WorkSlotInput, WorkTiming } from '@/features/planning/model/types'
import type {
  WorkOrderConsentSignatureDto,
  WorkOrderPriority,
  WorkOrderStatus,
} from '@/features/workOrders/model/types'

export type AppointmentStatus =
  | 'SCHEDULED'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW'

export type AppointmentJob = {
  id: string
  tenantId: string
  appointmentId: string
  name: string
  description: string | null
  durationMinutes: number
  position: number
  createdAt: string
  updatedAt: string
}

export type AppointmentJobInput = {
  /** Trabajo que ya existía (al editar): conserva su planificación. */
  id?: string
  name: string
  description?: string | null
  durationMinutes: number
  position?: number
  requiresBay?: boolean
  estimateSource?: 'MANUAL' | 'HISTORY' | 'TEMPLATE' | 'AI'
  estimateConfidence?: 'high' | 'medium' | 'low'
  estimateId?: string
}

export type Appointment = {
  id: string
  tenantId: string
  startAt: string
  endAt: string
  /** Día de una cita sin hora ('AAAA-MM-DD'); su `startAt` (00:00) no se pinta nunca. */
  scheduledDate?: string | null
  timing?: WorkTiming
  customerId: string | null
  vehicleId: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  title: string
  notes: string | null
  status: AppointmentStatus
  createdByUserId: string
  workOrderId: string | null
  sourceCalendarEventId: string | null
  createdAt: string
  updatedAt: string
  customer?: { id: string; name: string; phone?: string | null } | null
  vehicle?: { id: string; plate: string; brand?: string | null; model?: string | null } | null
  workOrder?: { id: string; internalNumber: string; status: WorkOrderStatus } | null
  jobs?: AppointmentJob[]
  slots?: WorkSlot[]
}

export type CreateAppointmentDto = {
  /** Cita de continuación de una OT existente. */
  workOrderId?: string
  customerId?: string | null
  vehicleId?: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  title?: string
  notes?: string | null
  status?: AppointmentStatus
  sourceCalendarEventId?: string
  jobs: AppointmentJobInput[]
  /** La primera franja es el slot principal (llegada del vehículo). */
  slots: WorkSlotInput[]
}

export type UpdateAppointmentDto = {
  customerId?: string | null
  vehicleId?: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  vehicleBrandText?: string | null
  vehicleModelText?: string | null
  title?: string
  notes?: string | null
  jobs?: AppointmentJobInput[]
  /** Lista completa de visitas (con `id` las existentes). */
  slots?: SlotSyncItem[]
}

export type ReceiveVehicleDto = {
  /** Título de la OT nueva (por defecto, el de la cita). */
  title?: string | null
  customerId?: string | null
  vehicleId?: string | null
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  consentSignature?: WorkOrderConsentSignatureDto
  priority?: WorkOrderPriority
  promisedAt?: string | null
}

/** @deprecated usar ReceiveVehicleDto */
export type ConvertAppointmentToWorkOrderDto = ReceiveVehicleDto

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Pendiente de llegar',
  // Estado antiguo, ya no se usa.
  CONFIRMED: 'Pendiente de llegar',
  COMPLETED: 'Vehículo recibido',
  CANCELLED: 'Cancelada',
  NO_SHOW: 'No se presentó',
}
