import type { WorkOrderConsentSignatureDto } from '@/features/workOrders/model/types'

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
  name: string
  description?: string | null
  durationMinutes: number
  position?: number
}

export type Appointment = {
  id: string
  tenantId: string
  resourceId: string
  startAt: string
  endAt: string
  customerId: string | null
  vehicleId: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  title: string
  notes: string | null
  status: AppointmentStatus
  createdByUserId: string
  workOrderId: string | null
  createdAt: string
  updatedAt: string
  customer?: { id: string; name: string } | null
  vehicle?: { id: string; plate: string; brand?: string | null; model?: string | null } | null
  workOrder?: { id: string; status: string } | null
  resource?: { id: string; name: string; type: string } | null
  jobs?: AppointmentJob[]
}

export type CreateAppointmentDto = {
  resourceId?: string
  startAt: string
  endAt: string
  customerId?: string | null
  vehicleId?: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  title?: string
  notes?: string | null
  status?: AppointmentStatus
  jobs: AppointmentJobInput[]
}

export type UpdateAppointmentDto = {
  resourceId?: string
  startAt?: string
  endAt?: string
  customerId?: string | null
  vehicleId?: string | null
  customerContactName?: string | null
  customerContactPhone?: string | null
  vehiclePlateText?: string | null
  title?: string
  notes?: string | null
  status?: AppointmentStatus
  jobs?: AppointmentJobInput[]
}

export type ConvertAppointmentToWorkOrderDto = {
  customerId?: string | null
  vehicleId?: string | null
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  consentSignature?: WorkOrderConsentSignatureDto
}
