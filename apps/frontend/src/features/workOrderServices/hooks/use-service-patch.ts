import { useMutation } from '@tanstack/react-query'
import { updateWorkOrderServiceRequest } from '@/features/workOrderServices/api/work-order-services-api'
import type { UpdateWorkOrderServiceDto, WorkOrderService } from '@/features/workOrderServices/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

/** Cambia nombre, estado o nota de un servicio con actualización optimista. */
export function useServicePatch(workOrderId: string, serviceId: string) {
  return useMutation({
    mutationFn: (payload: UpdateWorkOrderServiceDto) =>
      updateWorkOrderServiceRequest(workOrderId, serviceId, payload),
    onMutate: async (payload) => {
      const key = queryKeys.workOrderServices(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderService[]>(key)
      queryClient.setQueryData<WorkOrderService[]>(key, (current = []) =>
        current.map((item) => (item.id === serviceId ? ({ ...item, ...payload } as WorkOrderService) : item)),
      )
      return { previous, key }
    },
    onError: (_error, _payload, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) })
    },
  })
}
