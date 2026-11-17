import { useMutation, useQuery } from '@tanstack/react-query'
import {
  addStagingPickupNoteRequest,
  assignStagingSlotRequest,
  createStagingSlotRequest,
  deleteStagingSlotRequest,
  getStagingSlotsRequest,
  getWorkshopBacklogRequest,
  getWorkshopBoardRequest,
  releaseStagingSlotRequest,
  runWorkshopLaborActionRequest,
  updateStagingAssignmentRequest,
  updateStagingSlotRequest,
  updateWorkshopPlanRequest,
} from '@/features/workshopBoard/api/workshop-board-api'
import type {
  StagingKitStatus,
  UpdateStagingSlotDto,
  UpdateWorkshopPlanDto,
} from '@/features/workshopBoard/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

async function invalidateWorkshopBoard() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['workshop-board'], refetchType: 'all' }),
    queryClient.invalidateQueries({ queryKey: queryKeys.workshopBacklog, refetchType: 'all' }),
    queryClient.invalidateQueries({ queryKey: ['time-entries'], refetchType: 'all' }),
  ])
}

async function invalidateStaging() {
  await Promise.all([
    invalidateWorkshopBoard(),
    queryClient.invalidateQueries({ queryKey: ['workshop-staging-slots'], refetchType: 'all' }),
  ])
}

export function useWorkshopBoard(date: string, options?: { polling?: boolean }) {
  return useQuery({
    queryKey: queryKeys.workshopBoard(date),
    queryFn: () => getWorkshopBoardRequest(date),
    placeholderData: (previousData) => previousData,
    refetchInterval: options?.polling ? 15_000 : false,
    refetchIntervalInBackground: options?.polling,
    retry: options?.polling ? 2 : 1,
  })
}

export function useWorkshopBacklog() {
  return useQuery({
    queryKey: queryKeys.workshopBacklog,
    queryFn: getWorkshopBacklogRequest,
  })
}

export function useUpdateWorkshopPlan() {
  return useMutation({
    mutationFn: (payload: UpdateWorkshopPlanDto) => updateWorkshopPlanRequest(payload),
    onSuccess: invalidateWorkshopBoard,
  })
}

export function useWorkshopLaborAction() {
  return useMutation({
    mutationFn: ({ laborId, action }: { laborId: string; action: 'start' | 'stop' | 'complete' | 'reopen' }) =>
      runWorkshopLaborActionRequest(laborId, action),
    onSuccess: invalidateWorkshopBoard,
  })
}

export function useStagingSlots(availableOnly = false, enabled = true) {
  return useQuery({
    queryKey: queryKeys.workshopStagingSlots(availableOnly),
    queryFn: () => getStagingSlotsRequest(availableOnly),
    enabled,
  })
}

export function useCreateStagingSlot() {
  return useMutation({
    mutationFn: (code: string) => createStagingSlotRequest(code),
    onSuccess: invalidateStaging,
  })
}

export function useUpdateStagingSlot() {
  return useMutation({
    mutationFn: ({ slotId, payload }: { slotId: string; payload: UpdateStagingSlotDto }) =>
      updateStagingSlotRequest(slotId, payload),
    onSuccess: invalidateStaging,
  })
}

export function useDeleteStagingSlot() {
  return useMutation({
    mutationFn: (slotId: string) => deleteStagingSlotRequest(slotId),
    onSuccess: invalidateStaging,
  })
}

export function useAssignStagingSlot() {
  return useMutation({
    mutationFn: ({ workOrderId, stagingSlotId, kitStatus }: { workOrderId: string; stagingSlotId: string; kitStatus?: StagingKitStatus }) =>
      assignStagingSlotRequest(workOrderId, { stagingSlotId, kitStatus }),
    onSuccess: invalidateStaging,
  })
}

export function useUpdateStagingAssignment() {
  return useMutation({
    mutationFn: ({ workOrderId, payload }: { workOrderId: string; payload: { kitStatus?: StagingKitStatus; needsReview?: boolean } }) =>
      updateStagingAssignmentRequest(workOrderId, payload),
    onSuccess: invalidateStaging,
  })
}

export function useReleaseStagingSlot() {
  return useMutation({
    mutationFn: (workOrderId: string) => releaseStagingSlotRequest(workOrderId),
    onSuccess: invalidateStaging,
  })
}

export function useAddStagingPickupNote() {
  return useMutation({
    mutationFn: ({ workOrderId, note }: { workOrderId: string; note: string }) =>
      addStagingPickupNoteRequest(workOrderId, note),
    onSuccess: invalidateStaging,
  })
}
