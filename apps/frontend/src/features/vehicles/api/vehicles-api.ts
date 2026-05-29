import { httpRequest } from '@/shared/api/http-client'
import type { CreateVehicleDto, UpdateVehicleDto, Vehicle } from '@/features/vehicles/model/types'

export function getVehiclesRequest(params?: { customerId?: string; search?: string }) {
  const query = new URLSearchParams()
  if (params?.customerId) query.set('customerId', params.customerId)
  if (params?.search) query.set('search', params.search)
  const qs = query.toString()
  return httpRequest<Vehicle[]>(`/vehicles${qs ? `?${qs}` : ''}`)
}

export function getVehicleRequest(id: string) {
  return httpRequest<Vehicle>(`/vehicles/${id}`)
}

export function createVehicleRequest(payload: CreateVehicleDto) {
  return httpRequest<Vehicle>('/vehicles', {
    method: 'POST',
    body: payload,
  })
}

export function updateVehicleRequest(id: string, payload: UpdateVehicleDto) {
  return httpRequest<Vehicle>(`/vehicles/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteVehicleRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/vehicles/${id}`, {
    method: 'DELETE',
  })
}

export type PlateLookupData = {
  brand?: string
  model?: string
  year?: number
  fuelType?: string
  color?: string
  vin?: string
  engineCc?: number
  engineType?: string
}

export function lookupVehiclePlateRequest(plate: string) {
  return httpRequest<PlateLookupData | null>(
    `/vehicles/plate-lookup?plate=${encodeURIComponent(plate)}`,
  )
}
