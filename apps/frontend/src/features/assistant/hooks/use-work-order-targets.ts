import { useQuery } from '@tanstack/react-query'
import { getWorkOrderLaborsRequest, getWorkOrderServicesRequest } from '@/features/workOrderServices/api/work-order-services-api'
import { queryKeys } from '@/shared/api/query-keys'

/**
 * Trabajos y labores de una OT para cambiar el objetivo de una acción (fichaje, mano de obra,
 * material). Mismas peticiones y claves que la ficha de la OT (`GET /work-orders/:id/services` y
 * `/labors`, abiertas a todos los roles de taller), así comparten caché.
 */
export function useWorkOrderServices(workOrderId: string | null) {
  return useQuery({
    queryKey: queryKeys.workOrderServices(workOrderId ?? ''),
    queryFn: () => getWorkOrderServicesRequest(workOrderId!),
    enabled: Boolean(workOrderId),
    staleTime: 30_000,
  })
}

export function useWorkOrderLabors(workOrderId: string | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.workOrderLabors(workOrderId ?? ''),
    queryFn: () => getWorkOrderLaborsRequest(workOrderId!),
    enabled: Boolean(workOrderId) && enabled,
    staleTime: 30_000,
  })
}
