export type Vehicle = {
  id: string
  tenantId: string
  customerId: string
  plate: string
  brand?: string | null
  model?: string | null
  vin?: string | null
  createdAt: string
}

export type CreateVehicleDto = {
  customerId: string
  plate: string
  brand?: string
  model?: string
  vin?: string
}
