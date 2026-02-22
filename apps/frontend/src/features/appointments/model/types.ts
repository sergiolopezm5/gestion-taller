export type AppointmentStatus =
  | 'SCHEDULED'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW'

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
  title: string
  notes?: string | null
  status?: AppointmentStatus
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
}
