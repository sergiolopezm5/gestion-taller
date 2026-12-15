import { httpBlobRequest, httpRequest } from '@/shared/api/http-client'
import type {
  FluidProfileSource,
  FluidSourceName,
  IadaCategory,
  IadaListResult,
  IadaSelectResult,
  LookupResult,
  SelectResult,
  VehicleFluidsList,
} from '@/features/vehicleFluids/model/types'

export function getVehicleFluidsRequest(plate: string) {
  return httpRequest<VehicleFluidsList>(`/vehicle-fluids?plate=${encodeURIComponent(plate)}`)
}

/** Imagen del bote (WebP) por el endpoint autenticado; 404 = sin imagen, sea cual sea el motivo. */
export function getFluidProductImageRequest(params: {
  plate: string
  source: FluidProfileSource
  productId: string
}) {
  const path = `/vehicle-fluids/images/${encodeURIComponent(params.source)}/${encodeURIComponent(params.productId)}`
  return httpBlobRequest(`${path}?plate=${encodeURIComponent(params.plate)}`)
}

/** La pantalla siempre elige la fuente (D-450); la cascada sin `source` queda solo en el backend. */
export function lookupFluidsRequest(payload: { plate: string; source: FluidSourceName }) {
  return httpRequest<LookupResult>('/vehicle-fluids/lookup', { method: 'POST', body: payload })
}

export function selectFluidsRequest(payload: {
  plate: string
  source: FluidSourceName
  sourceVehicleId: string
}) {
  return httpRequest<SelectResult>('/vehicle-fluids/select', { method: 'POST', body: payload })
}

export function getIadaMakesRequest(category: IadaCategory) {
  return httpRequest<IadaListResult>(`/vehicle-fluids/iada/makes?category=${category}`)
}

export function getIadaModelsRequest(makeId: string) {
  return httpRequest<IadaListResult>(`/vehicle-fluids/iada/models?makeId=${encodeURIComponent(makeId)}`)
}

export function getIadaTypesRequest(modelId: string) {
  return httpRequest<IadaListResult>(`/vehicle-fluids/iada/types?modelId=${encodeURIComponent(modelId)}`)
}

export function selectIadaTypeRequest(payload: { plate: string; typeId: string }) {
  return httpRequest<IadaSelectResult>('/vehicle-fluids/iada/select', { method: 'POST', body: payload })
}
