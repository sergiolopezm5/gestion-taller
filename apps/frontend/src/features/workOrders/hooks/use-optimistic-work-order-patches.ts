import { useMutation } from '@tanstack/react-query'
import { updateWorkOrderPartRequest } from '@/features/workOrderParts/api/work-order-parts-api'
import type { UpdateWorkOrderPartDto, WorkOrderPart } from '@/features/workOrderParts/model/types'
import {
  updateWorkOrderServiceLaborRequest,
  updateWorkOrderServiceRequest,
} from '@/features/workOrderServices/api/work-order-services-api'
import type {
  UpdateWorkOrderServiceDto,
  UpdateWorkOrderServiceLaborDto,
  WorkOrderService,
  WorkOrderServiceLabor,
} from '@/features/workOrderServices/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

export function useOptimisticServicePatch(workOrderId: string, serviceId: string) {
  return useMutation({
    mutationFn: (payload: UpdateWorkOrderServiceDto) =>
      updateWorkOrderServiceRequest(workOrderId, serviceId, payload),
    onMutate: async (payload) => {
      const key = queryKeys.workOrderServices(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderService[]>(key)
      queryClient.setQueryData<WorkOrderService[]>(key, (current = []) =>
        current.map((item) => (item.id === serviceId ? { ...item, ...payload } : item)),
      )
      return { key, previous }
    },
    onError: (_error, _payload, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) })
    },
  })
}

export function useOptimisticLaborPatch(workOrderId: string, serviceId: string, laborId: string) {
  return useMutation({
    mutationFn: (payload: UpdateWorkOrderServiceLaborDto) =>
      updateWorkOrderServiceLaborRequest(workOrderId, serviceId, laborId, payload),
    onMutate: async (payload) => {
      const key = queryKeys.workOrderServiceLabors(workOrderId, serviceId)
      const previous = queryClient.getQueryData<WorkOrderServiceLabor[]>(key)
      queryClient.setQueryData<WorkOrderServiceLabor[]>(key, (current = []) =>
        current.map((item) => (item.id === laborId ? { ...item, ...payload } : item)),
      )
      return { key, previous }
    },
    onError: (_error, _payload, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServiceLabors(workOrderId, serviceId) })
    },
  })
}

export function useOptimisticPartPatch(workOrderId: string, partId: string) {
  return useMutation({
    mutationFn: (payload: UpdateWorkOrderPartDto) => updateWorkOrderPartRequest(workOrderId, partId, payload),
    onMutate: async (payload) => {
      const key = queryKeys.workOrderParts(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderPart[]>(key)
      queryClient.setQueryData<WorkOrderPart[]>(key, (current = []) =>
        current.map((item) => (item.id === partId ? { ...item, ...payload } : item)),
      )
      return { key, previous }
    },
    onError: (_error, _payload, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) })
    },
  })
}
