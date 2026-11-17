import { useMutation, useQuery } from '@tanstack/react-query'
import {
  assignWorkOrderShelfRequest,
  createShelfRequest,
  getShelvesRequest,
  getWorkOrderShelfRequest,
  releaseWorkOrderShelfRequest,
  updateShelfRequest,
  updateWorkOrderShelfRequest,
} from '@/features/shelves/api/shelves-api'
import type { ShelfKitStatus } from '@/features/shelves/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

async function invalidateShelves(workOrderId?: string, allWorkOrders = false) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['shelves'] }),
    queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
    queryClient.invalidateQueries({ queryKey: ['shop-day'] }),
    // Al mover una estantería ocupada también cambia la de la otra OT.
    ...(allWorkOrders
      ? [queryClient.invalidateQueries({ queryKey: ['work-order-shelf'] })]
      : workOrderId
        ? [queryClient.invalidateQueries({ queryKey: queryKeys.workOrderShelf(workOrderId) })]
        : []),
  ])
}

export function useShelves(availableOnly = false, enabled = true) {
  return useQuery({
    queryKey: queryKeys.shelves(availableOnly),
    queryFn: () => getShelvesRequest(availableOnly),
    enabled,
  })
}

export function useCreateShelf() {
  return useMutation({ mutationFn: createShelfRequest, onSuccess: () => invalidateShelves() })
}

export function useUpdateShelf() {
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { code?: string; isActive?: boolean } }) =>
      updateShelfRequest(id, payload),
    onSuccess: () => invalidateShelves(),
  })
}

export function useWorkOrderShelf(workOrderId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.workOrderShelf(workOrderId),
    queryFn: () => getWorkOrderShelfRequest(workOrderId),
    enabled: enabled && Boolean(workOrderId),
  })
}

export function useAssignWorkOrderShelf() {
  return useMutation({
    mutationFn: ({
      workOrderId,
      stagingSlotId,
      kitStatus,
      force,
    }: {
      workOrderId: string
      stagingSlotId: string
      kitStatus?: ShelfKitStatus
      force?: boolean
    }) => assignWorkOrderShelfRequest(workOrderId, { stagingSlotId, kitStatus, force }),
    onSuccess: (_data, vars) => invalidateShelves(vars.workOrderId, Boolean(vars.force)),
  })
}

export function useUpdateWorkOrderShelf() {
  return useMutation({
    mutationFn: ({ workOrderId, payload }: { workOrderId: string; payload: { kitStatus?: ShelfKitStatus; needsReview?: boolean } }) =>
      updateWorkOrderShelfRequest(workOrderId, payload),
    onSuccess: (_data, vars) => invalidateShelves(vars.workOrderId),
  })
}

export function useReleaseWorkOrderShelf() {
  return useMutation({
    mutationFn: (workOrderId: string) => releaseWorkOrderShelfRequest(workOrderId),
    onSuccess: (_data, workOrderId) => invalidateShelves(workOrderId),
  })
}
