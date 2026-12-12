import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getWorkOrderInspectionsRequest } from '@/features/workOrderInspections/api/work-order-inspections-api'
import { queryKeys } from '@/shared/api/query-keys'

/** Inspecciones de la OT vinculadas a un servicio (misma consulta que la pestaña Inspecciones). */
export function useServiceInspections(workOrderId: string, serviceId: string) {
  const query = useQuery({
    queryKey: queryKeys.workOrderInspections(workOrderId),
    queryFn: () => getWorkOrderInspectionsRequest(workOrderId),
  })
  const linked = useMemo(
    () =>
      (query.data ?? []).filter((inspection) =>
        inspection.linkedServices.some((service) => service.id === serviceId),
      ),
    [query.data, serviceId],
  )
  return { query, linked }
}
