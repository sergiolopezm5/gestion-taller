import { useMemo } from 'react'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { getAppointmentRequest } from '@/features/appointments/api/appointments-api'
import { sortVisits } from '@/features/planning/lib/visits'
import {
  autoPlaceWorkSlotRequest,
  createBayRequest,
  createWorkSlotRequest,
  deleteWorkSlotRequest,
  getBaysRequest,
  getCapacityDaysRequest,
  getCapacityResourcesRequest,
  getDayPlanRequest,
  getSlotSuggestionsRequest,
  syncWorkOrderSlotsRequest,
  getWorkOrderSlotsRequest,
  getWorkSlotBacklogRequest,
  unscheduleWorkSlotRequest,
  updateBayRequest,
  updateWorkSlotRequest,
} from '@/features/planning/api/planning-api'
import type {
  Bay,
  BayType,
  CreateWorkSlotDto,
  DayPlanParams,
  SlotSyncItem,
  SuggestParams,
  UpdateWorkSlotDto,
  WorkSlot,
  WorkSlotWaitingReason,
} from '@/features/planning/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

/** Todo lo que depende de la ocupación de la agenda. */
export async function invalidatePlanning() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['capacity'] }),
    queryClient.invalidateQueries({ queryKey: ['work-slots'] }),
    queryClient.invalidateQueries({ queryKey: ['agenda'] }),
    queryClient.invalidateQueries({ queryKey: ['shop-day'] }),
    queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
    queryClient.invalidateQueries({ queryKey: ['appointments'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
  ])
}

export function useCapacityResources() {
  return useQuery({ queryKey: queryKeys.capacityResources, queryFn: getCapacityResourcesRequest, staleTime: 60_000 })
}

export function useCapacityDays(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.capacityDays(from, to),
    queryFn: () => getCapacityDaysRequest(from, to),
    enabled: enabled && Boolean(from && to),
    placeholderData: keepPreviousData,
  })
}

export function useSlotSuggestions(params: SuggestParams | null) {
  return useQuery({
    queryKey: queryKeys.capacitySuggestions(params ?? {}),
    queryFn: () => getSlotSuggestionsRequest(params!),
    enabled: Boolean(params && params.durationMinutes >= 5),
    staleTime: 15_000,
  })
}

/** Agenda de un día con huecos libres (para colocar una visita de la duración indicada). */
export function useDayPlan(params: DayPlanParams | null) {
  return useQuery({
    queryKey: queryKeys.dayPlan(params ?? {}),
    queryFn: () => getDayPlanRequest(params!),
    enabled: Boolean(params?.date),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
}

export function useSyncWorkOrderSlots() {
  return useMutation({
    mutationFn: ({ workOrderId, slots }: { workOrderId: string; slots: SlotSyncItem[] }) =>
      syncWorkOrderSlotsRequest(workOrderId, slots),
    onSuccess: invalidatePlanning,
  })
}

export function useBays() {
  return useQuery({ queryKey: queryKeys.bays, queryFn: getBaysRequest })
}

export function useCreateBay() {
  return useMutation({
    mutationFn: (payload: { name: string; type?: BayType }) => createBayRequest(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.bays })
      await invalidatePlanning()
    },
  })
}

export function useUpdateBay() {
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<Pick<Bay, 'name' | 'type' | 'isActive' | 'position'>> }) =>
      updateBayRequest(id, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.bays })
      await invalidatePlanning()
    },
  })
}

export function useWorkSlotBacklog(enabled = true) {
  return useQuery({ queryKey: queryKeys.workSlotBacklog, queryFn: getWorkSlotBacklogRequest, enabled })
}

export function useWorkOrderSlots(workOrderId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.workOrderSlots(workOrderId),
    queryFn: () => getWorkOrderSlotsRequest(workOrderId),
    enabled: enabled && Boolean(workOrderId),
  })
}

/**
 * Todas las visitas (no canceladas) de la orden o la cita a la que pertenece una visita,
 * para enseñar el contexto al planificarla o al ver su ficha.
 */
export function useOwnerVisits(slot: Pick<WorkSlot, 'appointmentId' | 'workOrderId'> | null, enabled = true) {
  const workOrderId = slot?.workOrderId ?? ''
  const appointmentId = workOrderId ? '' : (slot?.appointmentId ?? '')
  const workOrderSlots = useWorkOrderSlots(workOrderId, enabled && Boolean(workOrderId))
  const appointment = useQuery({
    queryKey: queryKeys.appointment(appointmentId),
    queryFn: () => getAppointmentRequest(appointmentId),
    enabled: enabled && Boolean(appointmentId),
  })
  const source = workOrderId ? workOrderSlots.data : appointment.data?.slots
  const visits = useMemo(() => sortVisits((source ?? []).filter((visit) => visit.status !== 'CANCELLED')), [source])
  return {
    kind: workOrderId ? ('WORK_ORDER' as const) : appointmentId ? ('APPOINTMENT' as const) : null,
    visits,
    isLoading: workOrderId ? workOrderSlots.isLoading : appointment.isLoading,
  }
}

export function useCreateWorkSlot() {
  return useMutation({ mutationFn: (payload: CreateWorkSlotDto) => createWorkSlotRequest(payload), onSuccess: invalidatePlanning })
}

export function useUpdateWorkSlot() {
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateWorkSlotDto }) => updateWorkSlotRequest(id, payload),
    onSuccess: invalidatePlanning,
  })
}

export function useAutoPlaceWorkSlot() {
  return useMutation({ mutationFn: (id: string) => autoPlaceWorkSlotRequest(id), onSuccess: invalidatePlanning })
}

export function useUnscheduleWorkSlot() {
  return useMutation({
    mutationFn: ({ id, waitingReason }: { id: string; waitingReason?: WorkSlotWaitingReason }) =>
      unscheduleWorkSlotRequest(id, waitingReason),
    onSuccess: invalidatePlanning,
  })
}

export function useDeleteWorkSlot() {
  return useMutation({ mutationFn: (id: string) => deleteWorkSlotRequest(id), onSuccess: invalidatePlanning })
}
