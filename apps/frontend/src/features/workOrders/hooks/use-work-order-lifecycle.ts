import { useMutation, useQuery } from '@tanstack/react-query'
import {
  checkInWorkOrderRequest,
  checkOutWorkOrderRequest,
  getWorkOrderStatusHistoryRequest,
  updateWorkOrderRequest,
  updateWorkOrderStatusRequest,
} from '@/features/workOrders/api/work-orders-api'
import type {
  ChangeWorkOrderStatusDto,
  UpdateWorkOrderDto,
} from '@/features/workOrders/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

/** Todo lo que puede verse afectado por un cambio en el ciclo de vida de una OT. */
export async function invalidateWorkOrderLifecycle(workOrderId?: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.workflowColumns }),
    queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    queryClient.invalidateQueries({ queryKey: ['shop-day'] }),
    queryClient.invalidateQueries({ queryKey: ['agenda'] }),
    // Al crear la OT se le asigna estantería y al terminarla se libera.
    queryClient.invalidateQueries({ queryKey: ['shelves'] }),
    queryClient.invalidateQueries({ queryKey: ['work-order-shelf'] }),
    ...(workOrderId
      ? [
          queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.workOrderStatusHistory(workOrderId) }),
        ]
      : []),
  ])
}

export function useChangeWorkOrderStatus() {
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeWorkOrderStatusDto }) =>
      updateWorkOrderStatusRequest(id, payload),
    onSettled: async (_data, _error, vars) => {
      await invalidateWorkOrderLifecycle(vars.id)
    },
  })
}

export function useUpdateWorkOrderPlanningInfo() {
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Pick<UpdateWorkOrderDto, 'priority' | 'promisedAt' | 'title'> }) =>
      updateWorkOrderRequest(id, payload),
    onSuccess: async (_data, vars) => {
      await invalidateWorkOrderLifecycle(vars.id)
    },
  })
}

export function useCheckInWorkOrder() {
  return useMutation({
    mutationFn: (id: string) => checkInWorkOrderRequest(id),
    onSuccess: async (_data, id) => {
      await invalidateWorkOrderLifecycle(id)
    },
  })
}

export function useCheckOutWorkOrder() {
  return useMutation({
    mutationFn: (id: string) => checkOutWorkOrderRequest(id),
    onSuccess: async (_data, id) => {
      await invalidateWorkOrderLifecycle(id)
    },
  })
}

export function useWorkOrderStatusHistory(workOrderId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.workOrderStatusHistory(workOrderId),
    queryFn: () => getWorkOrderStatusHistoryRequest(workOrderId),
    enabled: enabled && Boolean(workOrderId),
  })
}
