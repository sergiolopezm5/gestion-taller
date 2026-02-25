import { useMutation, useQuery } from '@tanstack/react-query'
import {
  createWorkflowColumnRequest,
  deleteWorkflowColumnRequest,
  getWorkflowBoardRequest,
  getWorkflowCardPrefsRequest,
  getWorkflowColumnsRequest,
  moveWorkflowCardRequest,
  resetWorkflowCardPrefsRequest,
  updateWorkflowColumnRequest,
  updateWorkflowCardPrefsRequest,
  updateWorkflowCardTagsRequest,
  updateWorkflowUiPrefsRequest,
  resetWorkflowUiPrefsRequest,
} from '@/features/workflow/api/workflow-api'
import type {
  CreateWorkflowColumnDto,
  MoveWorkflowCardDto,
  UpdateWorkflowCardPrefsDto,
  UpdateWorkflowCardTagsDto,
  UpdateWorkflowUiPrefsDto,
  UpdateWorkflowColumnDto,
} from '@/features/workflow/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

export function useWorkflowColumns() {
  return useQuery({
    queryKey: queryKeys.workflowColumns,
    queryFn: getWorkflowColumnsRequest,
  })
}

export function useWorkflowBoard(search?: string) {
  return useQuery({
    queryKey: queryKeys.workflowBoard(search),
    queryFn: () => getWorkflowBoardRequest(search),
    placeholderData: (previousData) => previousData,
  })
}

export function useMoveWorkflowCard() {
  return useMutation({
    mutationFn: (payload: MoveWorkflowCardDto) => moveWorkflowCardRequest(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['workflow-board'], refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workflowColumns, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['work-orders'], refetchType: 'all' }),
      ])
    },
  })
}

export function useCreateWorkflowColumn() {
  return useMutation({
    mutationFn: (payload: CreateWorkflowColumnDto) => createWorkflowColumnRequest(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workflowColumns, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['workflow-board'], refetchType: 'all' }),
      ])
    },
  })
}

export function useUpdateWorkflowColumn() {
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateWorkflowColumnDto }) =>
      updateWorkflowColumnRequest(id, payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workflowColumns, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['workflow-board'], refetchType: 'all' }),
      ])
    },
  })
}

export function useDeleteWorkflowColumn() {
  return useMutation({
    mutationFn: (id: string) => deleteWorkflowColumnRequest(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workflowColumns, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['workflow-board'], refetchType: 'all' }),
      ])
    },
  })
}

export function useUpdateWorkflowCardTags() {
  return useMutation({
    mutationFn: ({ workOrderId, payload }: { workOrderId: string; payload: UpdateWorkflowCardTagsDto }) =>
      updateWorkflowCardTagsRequest(workOrderId, payload),
  })
}

export function useWorkflowCardPrefs() {
  return useQuery({
    queryKey: queryKeys.workflowCardPrefs,
    queryFn: getWorkflowCardPrefsRequest,
  })
}

export function useUpdateWorkflowCardPrefs() {
  return useMutation({
    mutationFn: (payload: UpdateWorkflowCardPrefsDto) => updateWorkflowCardPrefsRequest(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workflowCardPrefs })
    },
  })
}

export function useResetWorkflowCardPrefs() {
  return useMutation({
    mutationFn: () => resetWorkflowCardPrefsRequest(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workflowCardPrefs })
    },
  })
}

export function useUpdateWorkflowUiPrefs() {
  return useMutation({
    mutationFn: (payload: UpdateWorkflowUiPrefsDto) => updateWorkflowUiPrefsRequest(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workflowCardPrefs })
    },
  })
}

export function useResetWorkflowUiPrefs() {
  return useMutation({
    mutationFn: () => resetWorkflowUiPrefsRequest(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workflowCardPrefs })
    },
  })
}
