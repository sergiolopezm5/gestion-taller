import { useQuery } from '@tanstack/react-query'
import {
  getIadaMakesRequest,
  getIadaModelsRequest,
  getIadaTypesRequest,
} from '@/features/vehicleFluids/api/vehicle-fluids-api'
import type { IadaCategory } from '@/features/vehicleFluids/model/types'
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

/** Las listas de cada categoría van en su propia clave: los ids de IADA no se comparten (D-454). */
export function useIadaMakes(category: IadaCategory) {
  return useQuery({
    queryKey: queryKeys.fluidsIadaMakes(category),
    queryFn: () => getIadaMakesRequest(category),
    ...catalogOptions,
  })
}

export function useIadaModels(category: IadaCategory, makeId: string | null) {
  return useQuery({
    queryKey: queryKeys.fluidsIadaModels(category, makeId ?? ''),
    queryFn: () => getIadaModelsRequest(makeId as string),
    enabled: Boolean(makeId),
    ...catalogOptions,
  })
}

export function useIadaTypes(category: IadaCategory, modelId: string | null) {
  return useQuery({
    queryKey: queryKeys.fluidsIadaTypes(category, modelId ?? ''),
    queryFn: () => getIadaTypesRequest(modelId as string),
    enabled: Boolean(modelId),
    ...catalogOptions,
  })
}
