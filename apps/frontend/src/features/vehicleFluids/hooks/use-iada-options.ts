import { useQuery } from '@tanstack/react-query'
import {
  getIadaMakesRequest,
  getIadaModelsRequest,
  getIadaTypesRequest,
} from '@/features/vehicleFluids/api/vehicle-fluids-api'
import { queryKeys } from '@/shared/api/query-keys'

/**
 * El backend solo acepta ids de IADA servidos al taller en los últimos 15 min (D-423): las listas
 * caducan antes para no elegir un id que ya no vale. Volver a pedirlas no gasta cupo, porque el
 * catálogo está en la caché del servidor (D-424).
 */
export const IADA_LIST_STALE_MS = 10 * 60 * 1000

const catalogOptions = {
  staleTime: IADA_LIST_STALE_MS,
  gcTime: IADA_LIST_STALE_MS,
  retry: false,
  refetchOnWindowFocus: false,
} as const

export function useIadaMakes(enabled: boolean) {
  return useQuery({ queryKey: queryKeys.fluidsIadaMakes, queryFn: getIadaMakesRequest, enabled, ...catalogOptions })
}

export function useIadaModels(makeId: string | null) {
  return useQuery({
    queryKey: queryKeys.fluidsIadaModels(makeId ?? ''),
    queryFn: () => getIadaModelsRequest(makeId as string),
    enabled: Boolean(makeId),
    ...catalogOptions,
  })
}

export function useIadaTypes(modelId: string | null) {
  return useQuery({
    queryKey: queryKeys.fluidsIadaTypes(modelId ?? ''),
    queryFn: () => getIadaTypesRequest(modelId as string),
    enabled: Boolean(modelId),
    ...catalogOptions,
  })
}
