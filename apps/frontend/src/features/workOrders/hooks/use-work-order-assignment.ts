import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import type { Customer } from '@/features/customers/model/types'
import type { TemporaryVehicleValue } from '@/features/vehicles/lib/temporary-vehicle'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import type { Vehicle } from '@/features/vehicles/model/types'
import { useOptimisticWorkOrderPatch } from '@/features/workOrders/hooks/use-optimistic-work-order-patches'
import type { UpdateWorkOrderDto, WorkOrderDetail } from '@/features/workOrders/model/types'
import { queryKeys } from '@/shared/api/query-keys'

export type PendingDefinitiveAssignment =
  | { kind: 'customer'; customerId: string; customerName: string }
  | {
      kind: 'vehicle'
      vehicle: Vehicle
      customerName: string | null
      finalizesCustomer: boolean
    }

export type WorkOrderQuickCreateState =
  | { mode: 'customer'; initialValue: string }
  | { mode: 'vehicle'; initialValue: string }
  | null

/**
 * Shared customer/vehicle assignment logic for a work order: definitive vs
 * temporary assignments, the confirm-before-finalize flow and quick-create.
 * Used by the header summary cards and the side info panel so both stay in sync.
 */
export function useWorkOrderAssignment(
  order: WorkOrderDetail,
  options?: {
    onCustomerSaved?: () => void
    onVehicleSaved?: () => void
  },
) {
  const queryClient = useQueryClient()
  const patchWorkOrder = useOptimisticWorkOrderPatch(order.id)

  const [temporaryCustomerName, setTemporaryCustomerName] = useState(
    order.customerContactName ?? '',
  )
  const [temporaryCustomerPhone, setTemporaryCustomerPhone] = useState(
    order.customerContactPhone ?? '',
  )
  const [temporaryVehiclePlate, setTemporaryVehiclePlate] = useState(order.vehiclePlateText ?? '')
  const [temporaryVehicleBrand, setTemporaryVehicleBrand] = useState(order.vehicleBrandText ?? '')
  const [temporaryVehicleModel, setTemporaryVehicleModel] = useState(order.vehicleModelText ?? '')
  const [pendingDefinitiveAssignment, setPendingDefinitiveAssignment] =
    useState<PendingDefinitiveAssignment | null>(null)
  const [quickCreate, setQuickCreate] = useState<WorkOrderQuickCreateState>(null)

  // Resync the temporary drafts when the order changes elsewhere (e.g. the
  // other consumer of this hook saved a temporary contact/plate).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTemporaryCustomerName(order.customerContactName ?? '')
  }, [order.customerContactName])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTemporaryCustomerPhone(order.customerContactPhone ?? '')
  }, [order.customerContactPhone])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTemporaryVehiclePlate(order.vehiclePlateText ?? '')
  }, [order.vehiclePlateText])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTemporaryVehicleBrand(order.vehicleBrandText ?? '')
  }, [order.vehicleBrandText])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTemporaryVehicleModel(order.vehicleModelText ?? '')
  }, [order.vehicleModelText])

  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
  })

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
  })

  const customers = customersQuery.data ?? []
  const vehicles = useMemo(() => vehiclesQuery.data ?? [], [vehiclesQuery.data])
  const customerLocked = Boolean(order.customerId)
  const vehicleLocked = Boolean(order.vehicleId)

  const visibleVehicles = useMemo(
    () =>
      order.customerId
        ? vehicles.filter((vehicle) => vehicle.customerId === order.customerId)
        : vehicles,
    [order.customerId, vehicles],
  )

  /** Guarda y relanza el error del servidor, para quien lo pinta en su campo (panel de información). */
  async function savePatchOrThrow(payload: UpdateWorkOrderDto) {
    if (Object.keys(payload).length === 0) return
    await patchWorkOrder.mutateAsync(payload)
  }

  async function savePatch(payload: UpdateWorkOrderDto) {
    try {
      await savePatchOrThrow(payload)
      return true
    } catch {
      return false
    }
  }

  async function finalizeCustomer(nextCustomerId: string) {
    const saved = await savePatch({ customerId: nextCustomerId })
    if (saved) options?.onCustomerSaved?.()
  }

  function requestCustomerSelection(nextCustomerId: string | null, selectedCustomer?: Customer) {
    if (!nextCustomerId) return
    if (
      order.customerContactName ||
      order.customerContactPhone ||
      temporaryCustomerName ||
      temporaryCustomerPhone
    ) {
      const customer = selectedCustomer ?? customers.find((item) => item.id === nextCustomerId)
      setPendingDefinitiveAssignment({
        kind: 'customer',
        customerId: nextCustomerId,
        customerName: customer?.name ?? 'el cliente seleccionado',
      })
      return
    }
    void finalizeCustomer(nextCustomerId)
  }

  async function finalizeVehicle(vehicle: Vehicle) {
    const payload: UpdateWorkOrderDto = {}
    if (vehicle.id !== order.vehicleId) {
      payload.vehicleId = vehicle.id
    }
    if (vehicle.customerId !== order.customerId) {
      payload.customerId = vehicle.customerId
    }

    const saved = await savePatch(payload)
    if (saved) options?.onVehicleSaved?.()
  }

  function requestVehicleSelection(nextVehicleId: string | null, selectedVehicle?: Vehicle) {
    if (!nextVehicleId) return
    const vehicle = selectedVehicle ?? vehicles.find((item) => item.id === nextVehicleId)
    if (!vehicle) return

    if (
      order.vehiclePlateText ||
      order.vehicleBrandText ||
      order.vehicleModelText ||
      order.customerContactName ||
      order.customerContactPhone ||
      temporaryVehiclePlate ||
      temporaryVehicleBrand ||
      temporaryVehicleModel ||
      temporaryCustomerName ||
      temporaryCustomerPhone
    ) {
      const finalizesCustomer = vehicle.customerId !== order.customerId
      setPendingDefinitiveAssignment({
        kind: 'vehicle',
        vehicle,
        customerName:
          customers.find((customer) => customer.id === vehicle.customerId)?.name ?? null,
        finalizesCustomer,
      })
      return
    }
    void finalizeVehicle(vehicle)
  }

  async function saveTemporaryCustomer(name: string, phone: string) {
    await savePatch({
      customerContactName: name.trim() || null,
      customerContactPhone: phone.trim() || null,
    })
  }

  async function saveTemporaryVehicle({ plate, brand, model }: TemporaryVehicleValue) {
    await savePatch({
      vehiclePlateText: plate.trim().toUpperCase() || null,
      vehicleBrandText: brand.trim() || null,
      vehicleModelText: model.trim() || null,
    })
  }

  function appendCustomerToCache(customer: Customer) {
    queryClient.setQueryData<Customer[]>(queryKeys.customers(), (current = []) => {
      if (current.some((item) => item.id === customer.id)) return current
      return [customer, ...current]
    })
  }

  function appendVehicleToCache(vehicle: Vehicle) {
    queryClient.setQueryData<Vehicle[]>(queryKeys.vehicles(), (current = []) => {
      if (current.some((item) => item.id === vehicle.id)) return current
      return [vehicle, ...current]
    })
  }

  return {
    customers,
    vehicles,
    visibleVehicles,
    customersLoading: customersQuery.isLoading,
    vehiclesLoading: vehiclesQuery.isLoading,
    customerLocked,
    vehicleLocked,
    temporaryCustomerName,
    setTemporaryCustomerName,
    temporaryCustomerPhone,
    setTemporaryCustomerPhone,
    temporaryVehiclePlate,
    setTemporaryVehiclePlate,
    temporaryVehicleBrand,
    setTemporaryVehicleBrand,
    temporaryVehicleModel,
    setTemporaryVehicleModel,
    pendingDefinitiveAssignment,
    setPendingDefinitiveAssignment,
    quickCreate,
    setQuickCreate,
    isSaving: patchWorkOrder.isPending,
    savePatch,
    savePatchOrThrow,
    finalizeCustomer,
    finalizeVehicle,
    requestCustomerSelection,
    requestVehicleSelection,
    saveTemporaryCustomer,
    saveTemporaryVehicle,
    appendCustomerToCache,
    appendVehicleToCache,
  }
}

export type WorkOrderAssignment = ReturnType<typeof useWorkOrderAssignment>
