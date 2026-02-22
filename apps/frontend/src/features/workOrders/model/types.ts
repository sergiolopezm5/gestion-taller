export type WorkOrderStatus = 'RECEIVED' | 'IN_PROGRESS' | 'WAITING_PARTS' | 'DONE' | 'CANCELLED'

export type WorkOrderListItem = {
  id: string
  tenantId: string
  customerId: string | null
  vehicleId: string | null
  status: WorkOrderStatus
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  consentGiven: boolean
  createdAt: string
  updatedAt: string
  customer: {
    id: string
    name: string
  } | null
  vehicle: {
    id: string
    plate: string
    brand?: string | null
    model?: string | null
  } | null
}

export type WorkOrderDetail = {
  id: string
  tenantId: string
  customerId: string | null
  vehicleId: string | null
  status: WorkOrderStatus
  km?: number | null
  fuelLevel?: number | null
  notes?: string | null
  consentGiven: boolean
  createdAt: string
  updatedAt: string
  customer: {
    id: string
    name: string
    email?: string | null
    phone?: string | null
  } | null
  vehicle: {
    id: string
    plate: string
    brand?: string | null
    model?: string | null
    vin?: string | null
  } | null
}

export type CreateWorkOrderDto = {
  customerId: string
  vehicleId: string
  km?: number
  fuelLevel?: number
  notes?: string
  consentGiven?: boolean
}
