export type FuelType = 'GASOLINE' | 'DIESEL' | 'ELECTRIC' | 'HYBRID' | 'LPG' | 'OTHER'

export type Vehicle = {
  id: string
  tenantId: string
  customerId: string
  plate: string
  brand?: string | null
  model?: string | null
  vin?: string | null
  year?: number | null
  color?: string | null
  fuelType?: FuelType | null
  engineCc?: number | null
  engineType?: string | null
  notes?: string | null
  itvExpiryDate?: string | null
  insuranceExpiryDate?: string | null
  currentKm?: number | null
  createdAt: string
  updatedAt: string
  customer?: { id: string; name: string; phone?: string | null; nif?: string | null } | null
}

export type CreateVehicleDto = {
  customerId: string
  plate: string
  brand?: string
  model?: string
  vin?: string
  year?: number
  color?: string
  fuelType?: FuelType
  engineCc?: number
  engineType?: string
  notes?: string
  itvExpiryDate?: string
  insuranceExpiryDate?: string
  currentKm?: number
}

export type UpdateVehicleDto = Omit<Partial<CreateVehicleDto>, 'customerId'>
