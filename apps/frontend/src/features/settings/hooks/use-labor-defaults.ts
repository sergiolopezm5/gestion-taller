import { useQuery } from '@tanstack/react-query'
import { getLaborDefaultsRequest } from '@/features/settings/api/settings-api'
import { queryKeys } from '@/shared/api/query-keys'

/** Tarifa de mano de obra del taller (€/h) como cadena (`"45.00"`), o `null` si no hay. */
export function useDefaultLaborRate(enabled = true): string | null {
  const query = useQuery({
    queryKey: queryKeys.laborDefaults,
    queryFn: getLaborDefaultsRequest,
    enabled,
    staleTime: 5 * 60 * 1000,
  })
  return query.data?.defaultLaborRate ?? null
}
