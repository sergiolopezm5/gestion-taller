export type WorkOrderStatus = 'RECEIVED' | 'IN_PROGRESS' | 'WAITING_PARTS' | 'DONE' | 'CANCELLED'

export type WorkOrderListItem = {
  id: string
  tenantId: string
  customerId: string
  vehicleId: string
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
  }
  vehicle: {
    id: string
    plate: string
    brand?: string | null
    model?: string | null
  }
}

export type WorkOrderDetail = {
  id: string
  tenantId: string
  customerId: string
  vehicleId: string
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
  }
  vehicle: {
    id: string
    plate: string
    brand?: string | null
    model?: string | null
    vin?: string | null
  }
}

export type CreateWorkOrderDto = {
  customerId: string
  vehicleId: string
  km?: number
  fuelLevel?: number
  notes?: string
  consentGiven?: boolean
}
