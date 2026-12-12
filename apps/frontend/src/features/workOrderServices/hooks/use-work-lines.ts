import { useMutation } from '@tanstack/react-query'
import {
  createWorkOrderLaborRequest,
  deleteWorkOrderLaborRequest,
  reorderWorkOrderLaborsRequest,
  updateWorkOrderLaborRequest,
} from '@/features/workOrderServices/api/work-order-services-api'
import type {
  CreateWorkOrderLaborDto,
  UpdateWorkOrderLaborDto,
  WorkOrderServiceLabor,
} from '@/features/workOrderServices/model/types'
import {
  createWorkOrderPartRequest,
  deleteWorkOrderPartRequest,
  reorderWorkOrderPartsRequest,
  updateWorkOrderPartRequest,
} from '@/features/workOrderParts/api/work-order-parts-api'
import type {
  CreateWorkOrderPartDto,
  UpdateWorkOrderPartDto,
  WorkOrderPart,
} from '@/features/workOrderParts/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import {
  calculateLaborNetSubtotal,
  calculatePartNetSubtotal,
} from '@/features/workOrders/lib/work-order-pricing'

/** Refresca todo lo que cambia al tocar M.O. o material (también las consultas por servicio, que usan otros sitios). */
export function invalidateWorkLines(workOrderId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.workOrderLabors(workOrderId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServiceLaborsAll }),
    queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
  ])
}

export function getPartUnitPrice(part: WorkOrderPart) {
  return part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot
}

/**
 * Mutaciones de M.O. y material de una OT: una sola fuente (`workOrderLabors` y `workOrderParts`) para
 * la vista plana, las tarjetas de servicio y «General de la OT». Mover una línea es un PATCH con
 * `serviceId` (`null` = General).
 */
export function useWorkLines(workOrderId: string) {
  const laborsKey = queryKeys.workOrderLabors(workOrderId)
  const partsKey = queryKeys.workOrderParts(workOrderId)

  const createLabor = useMutation({
    mutationFn: (payload: CreateWorkOrderLaborDto) => createWorkOrderLaborRequest(workOrderId, payload),
    onSuccess: () => invalidateWorkLines(workOrderId),
  })

  const patchLabor = useMutation({
    mutationFn: ({ laborId, payload }: { laborId: string; payload: UpdateWorkOrderLaborDto }) =>
      updateWorkOrderLaborRequest(workOrderId, laborId, payload),
    onMutate: async ({ laborId, payload }) => {
      const previous = queryClient.getQueryData<WorkOrderServiceLabor[]>(laborsKey)
      queryClient.setQueryData<WorkOrderServiceLabor[]>(laborsKey, (current = []) =>
        current.map((labor) => {
          if (labor.id !== laborId) return labor
          const next = { ...labor, ...payload } as WorkOrderServiceLabor
          return {
            ...next,
            subtotalSnapshot: String(
              calculateLaborNetSubtotal({
                billedMinutes: next.billedMinutes,
                hourlyRate: next.rateSnapshot,
                discountPercent: next.discountPercent,
              }),
            ),
          }
        }),
      )
      return { previous }
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(laborsKey, context.previous)
    },
    onSettled: () => invalidateWorkLines(workOrderId),
  })

  const deleteLabor = useMutation({
    mutationFn: (laborId: string) => deleteWorkOrderLaborRequest(workOrderId, laborId),
    onSuccess: () => invalidateWorkLines(workOrderId),
  })

  const reorderLabors = useMutation({
    mutationFn: ({ serviceId, orderedIds }: { serviceId: string | null; orderedIds: string[] }) =>
      reorderWorkOrderLaborsRequest(workOrderId, { serviceId, orderedIds }),
    onMutate: async ({ orderedIds }) => {
      const previous = queryClient.getQueryData<WorkOrderServiceLabor[]>(laborsKey)
      queryClient.setQueryData<WorkOrderServiceLabor[]>(laborsKey, (current = []) => {
        const position = new Map(orderedIds.map((id, index) => [id, index]))
        return current.map((labor) =>
          position.has(labor.id) ? { ...labor, position: position.get(labor.id)! } : labor,
        )
      })
      return { previous }
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(laborsKey, context.previous)
    },
    onSettled: () => invalidateWorkLines(workOrderId),
  })

  const createPart = useMutation({
    mutationFn: (payload: CreateWorkOrderPartDto) => createWorkOrderPartRequest(workOrderId, payload),
    onSuccess: () => invalidateWorkLines(workOrderId),
  })

  const patchPart = useMutation({
    mutationFn: ({ partId, payload }: { partId: string; payload: UpdateWorkOrderPartDto }) =>
      updateWorkOrderPartRequest(workOrderId, partId, payload),
    onMutate: async ({ partId, payload }) => {
      const previous = queryClient.getQueryData<WorkOrderPart[]>(partsKey)
      queryClient.setQueryData<WorkOrderPart[]>(partsKey, (current = []) =>
        current.map((part) => {
          if (part.id !== partId) return part
          const next = { ...part, ...payload } as WorkOrderPart
          return {
            ...next,
            subtotalSnapshot: String(
              calculatePartNetSubtotal({
                quantity: next.quantity,
                unitPrice: getPartUnitPrice(next),
                discountPercent: next.saleDiscountPercent,
              }),
            ),
          }
        }),
      )
      return { previous }
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(partsKey, context.previous)
    },
    onSettled: () => invalidateWorkLines(workOrderId),
  })

  const deletePart = useMutation({
    mutationFn: (partId: string) => deleteWorkOrderPartRequest(workOrderId, partId),
    onSuccess: () => invalidateWorkLines(workOrderId),
  })

  const reorderParts = useMutation({
    mutationFn: ({ serviceId, orderedIds }: { serviceId: string | null; orderedIds: string[] }) =>
      reorderWorkOrderPartsRequest(workOrderId, { serviceId, orderedIds }),
    onMutate: async ({ orderedIds }) => {
      const previous = queryClient.getQueryData<WorkOrderPart[]>(partsKey)
      queryClient.setQueryData<WorkOrderPart[]>(partsKey, (current = []) => {
        const position = new Map(orderedIds.map((id, index) => [id, index]))
        return current.map((part) =>
          position.has(part.id) ? { ...part, position: position.get(part.id)! } : part,
        )
      })
      return { previous }
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(partsKey, context.previous)
    },
    onSettled: () => invalidateWorkLines(workOrderId),
  })

  return { createLabor, patchLabor, deleteLabor, reorderLabors, createPart, patchPart, deletePart, reorderParts }
}
