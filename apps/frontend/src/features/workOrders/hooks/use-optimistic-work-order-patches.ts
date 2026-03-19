import { useMutation } from '@tanstack/react-query'
import type { Customer } from '@/features/customers/model/types'
import { updateWorkOrderPartRequest } from '@/features/workOrderParts/api/work-order-parts-api'
import type { UpdateWorkOrderPartDto, WorkOrderPart } from '@/features/workOrderParts/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { updateWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import type { UpdateWorkOrderDto, WorkOrderDetail, WorkOrderListItem } from '@/features/workOrders/model/types'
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

export function useOptimisticWorkOrderPatch(workOrderId: string) {
  return useMutation({
    mutationFn: (payload: UpdateWorkOrderDto) => updateWorkOrderRequest(workOrderId, payload),
    onMutate: async (payload) => {
      const detailKey = queryKeys.workOrderDetail(workOrderId)
      const previousDetail = queryClient.getQueryData<WorkOrderDetail>(detailKey)
      const customers = queryClient.getQueryData<Customer[]>(queryKeys.customers()) ?? []
      const vehicles = queryClient.getQueryData<Vehicle[]>(queryKeys.vehicles()) ?? []

      queryClient.setQueryData<WorkOrderDetail>(detailKey, (current) => {
        if (!current) return current

        const nextCustomerId =
          Object.prototype.hasOwnProperty.call(payload, 'customerId')
            ? (payload.customerId ?? null)
            : current.customerId
        const nextVehicleId =
          Object.prototype.hasOwnProperty.call(payload, 'vehicleId')
            ? (payload.vehicleId ?? null)
            : current.vehicleId

        const selectedCustomer = nextCustomerId ? customers.find((item) => item.id === nextCustomerId) : null
        const selectedVehicle = nextVehicleId ? vehicles.find((item) => item.id === nextVehicleId) : null

        const nextCustomer = Object.prototype.hasOwnProperty.call(payload, 'customerId')
          ? (selectedCustomer
              ? {
                  id: selectedCustomer.id,
                  name: selectedCustomer.name,
                  email: selectedCustomer.email ?? null,
                  phone: selectedCustomer.phone ?? null,
                }
              : null)
          : current.customer
        const nextVehicle = Object.prototype.hasOwnProperty.call(payload, 'vehicleId')
          ? (selectedVehicle
              ? {
                  id: selectedVehicle.id,
                  plate: selectedVehicle.plate,
                  brand: selectedVehicle.brand ?? null,
                  model: selectedVehicle.model ?? null,
                  vin: selectedVehicle.vin ?? null,
                }
              : null)
          : current.vehicle

        return {
          ...current,
          ...payload,
          customerId: nextCustomerId,
          vehicleId: nextVehicleId,
          customer: nextCustomer,
          vehicle: nextVehicle,
          notes:
            Object.prototype.hasOwnProperty.call(payload, 'notes')
              ? (payload.notes ?? null)
              : current.notes,
          km:
            Object.prototype.hasOwnProperty.call(payload, 'km')
              ? (payload.km ?? null)
              : current.km,
          fuelLevel:
            Object.prototype.hasOwnProperty.call(payload, 'fuelLevel')
              ? (payload.fuelLevel ?? null)
              : current.fuelLevel,
        }
      })

      const previousLists = queryClient.getQueriesData<WorkOrderListItem[]>({
        queryKey: ['work-orders'],
      })
      const patchedCustomerId =
        Object.prototype.hasOwnProperty.call(payload, 'customerId') ? (payload.customerId ?? null) : undefined
      const patchedVehicleId =
        Object.prototype.hasOwnProperty.call(payload, 'vehicleId') ? (payload.vehicleId ?? null) : undefined

      queryClient.setQueriesData<WorkOrderListItem[]>({ queryKey: ['work-orders'] }, (current) => {
        if (!current) return current
        return current.map((item) =>
          item.id === workOrderId
            ? {
                ...item,
                ...payload,
                customerId:
                  Object.prototype.hasOwnProperty.call(payload, 'customerId')
                    ? (payload.customerId ?? null)
                    : item.customerId,
                vehicleId:
                  Object.prototype.hasOwnProperty.call(payload, 'vehicleId')
                    ? (payload.vehicleId ?? null)
                    : item.vehicleId,
                customer:
                  Object.prototype.hasOwnProperty.call(payload, 'customerId')
                    ? (patchedCustomerId
                        ? (() => {
                            const selectedCustomer = customers.find((candidate) => candidate.id === patchedCustomerId)
                            if (!selectedCustomer) return null
                            return {
                              id: selectedCustomer.id,
                              name: selectedCustomer.name,
                            }
                          })()
                        : null)
                    : item.customer,
                vehicle:
                  Object.prototype.hasOwnProperty.call(payload, 'vehicleId')
                    ? (patchedVehicleId
                        ? (() => {
                            const selectedVehicle = vehicles.find((candidate) => candidate.id === patchedVehicleId)
                            if (!selectedVehicle) return null
                            return {
                              id: selectedVehicle.id,
                              plate: selectedVehicle.plate,
                              brand: selectedVehicle.brand ?? null,
                              model: selectedVehicle.model ?? null,
                            }
                          })()
                        : null)
                    : item.vehicle,
              }
            : item,
        )
      })

      return { detailKey, previousDetail, previousLists }
    },
    onError: (_error, _payload, context) => {
      if (context?.previousDetail) {
        queryClient.setQueryData(context.detailKey, context.previousDetail)
      }
      context?.previousLists?.forEach(([key, data]) => {
        queryClient.setQueryData(key, data)
      })
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
      ])
    },
  })
}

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
