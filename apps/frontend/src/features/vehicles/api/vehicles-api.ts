import { httpRequest } from '@/shared/api/http-client'
import type { CreateVehicleDto, Vehicle } from '@/features/vehicles/model/types'

export function getVehiclesRequest(customerId?: string) {
  const params = customerId ? `?customerId=${encodeURIComponent(customerId)}` : ''
  return httpRequest<Vehicle[]>(`/vehicles${params}`)
}

export function createVehicleRequest(payload: CreateVehicleDto) {
  return httpRequest<Vehicle>('/vehicles', {
    method: 'POST',
    body: payload,
  })
}
