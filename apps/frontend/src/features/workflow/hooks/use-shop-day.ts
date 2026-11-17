import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import {
  autoPlanRequest,
  completeWorkSlotRequest,
  getOrganizerRequest,
  getShopDayRequest,
  pauseWorkSlotRequest,
  setJobDoneRequest,
  splitAppointmentJobsRequest,
  splitWorkSlotRequest,
  startWorkSlotRequest,
} from '@/features/workflow/api/shop-day-api'
import { invalidatePlanning } from '@/features/planning/hooks/use-planning'
import { invalidateWorkOrderLifecycle } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import { queryKeys } from '@/shared/api/query-keys'

async function invalidateAll() {
  await Promise.all([invalidatePlanning(), invalidateWorkOrderLifecycle()])
}

/** `null`: el día de trabajo (hoy o, si hoy está cerrado, el próximo día abierto). */
export function useShopDay(date: string | null) {
  return useQuery({
    queryKey: queryKeys.shopDay(date ?? 'work'),
    queryFn: () => getShopDayRequest(date),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  })
}

/** Organizador de Plan (no depende del día que se esté viendo). */
export function useOrganizer(enabled = true) {
  return useQuery({
    queryKey: queryKeys.shopDayOrganizer,
    queryFn: getOrganizerRequest,
    enabled,
    refetchInterval: 30_000,
  })
}

export function useSplitWorkSlot() {
  return useMutation({ mutationFn: splitWorkSlotRequest, onSuccess: invalidateAll })
}

export function useSplitAppointmentJobs() {
  return useMutation({
    mutationFn: ({ appointmentId, jobIds }: { appointmentId: string; jobIds: string[] }) =>
      splitAppointmentJobsRequest(appointmentId, jobIds),
    onSuccess: invalidateAll,
  })
}

export function useAutoPlan() {
  return useMutation({
    mutationFn: autoPlanRequest,
    onSuccess: async (result) => {
      if (result.applied) await invalidateAll()
    },
  })
}

export function useSetJobDone() {
  return useMutation({
    mutationFn: ({ workOrderId, serviceId, done }: { workOrderId: string; serviceId: string; done: boolean }) =>
      setJobDoneRequest(workOrderId, serviceId, done),
    onSuccess: invalidateAll,
  })
}

export function useStartWorkSlot() {
  return useMutation({ mutationFn: startWorkSlotRequest, onSuccess: invalidateAll })
}

export function usePauseWorkSlot() {
  return useMutation({ mutationFn: pauseWorkSlotRequest, onSuccess: invalidateAll })
}

export function useCompleteWorkSlot() {
  return useMutation({ mutationFn: completeWorkSlotRequest, onSuccess: invalidateAll })
}
