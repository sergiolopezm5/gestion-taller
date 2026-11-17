import { useMutation, useQuery } from '@tanstack/react-query'
import {
  getWorkflowBoardRequest,
  getWorkflowCardPrefsRequest,
  getWorkflowColumnsRequest,
  reorderWorkflowColumnsRequest,
  resetWorkflowCardPrefsRequest,
  updateWorkflowCardPrefsRequest,
  updateWorkflowCardTagsRequest,
  updateWorkflowColumnRequest,
  updateWorkflowUiPrefsRequest,
} from '@/features/workflow/api/workflow-api'
import type {
  UpdateWorkflowCardPrefsDto,
  UpdateWorkflowCardTagsDto,
  UpdateWorkflowColumnDto,
  UpdateWorkflowUiPrefsDto,
  WorkflowFilters,
} from '@/features/workflow/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

async function invalidateColumns() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.workflowColumns }),
    queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
  ])
}

export function useWorkflowColumns(enabled = true) {
  return useQuery({
    queryKey: queryKeys.workflowColumns,
    queryFn: getWorkflowColumnsRequest,
    enabled,
  })
}

export function useWorkflowBoard(filters: WorkflowFilters, enabled = true) {
  return useQuery({
    queryKey: queryKeys.workflowBoard(filters as Record<string, unknown>),
    queryFn: () => getWorkflowBoardRequest(filters),
    placeholderData: (previousData) => previousData,
    enabled,
    refetchInterval: 60_000,
  })
}

export function useUpdateWorkflowColumn() {
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateWorkflowColumnDto }) =>
      updateWorkflowColumnRequest(id, payload),
    onSuccess: invalidateColumns,
  })
}

export function useReorderWorkflowColumns() {
  return useMutation({
    mutationFn: (columnIds: string[]) => reorderWorkflowColumnsRequest(columnIds),
    onSuccess: invalidateColumns,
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
    mutationFn: resetWorkflowCardPrefsRequest,
    onSuccess: (prefs) => {
      queryClient.setQueryData(queryKeys.workflowCardPrefs, prefs)
    },
  })
}

/** Añadir o quitar etiquetas desde la tarjeta, con refresco del tablero. */
export function useWorkflowCardTagActions() {
  const mutation = useUpdateWorkflowCardTags()
  async function refresh(workOrderId: string) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
    ])
  }
  return {
    addTag: async (workOrderId: string, payload: { tag: string; colorKey: UpdateWorkflowCardTagsDto['colorKey'] }) => {
      await mutation.mutateAsync({ workOrderId, payload: { action: 'ADD', tag: payload.tag, colorKey: payload.colorKey } })
      await refresh(workOrderId)
    },
    removeTag: async (workOrderId: string, tag: string) => {
      await mutation.mutateAsync({ workOrderId, payload: { action: 'REMOVE', tag } })
      await refresh(workOrderId)
    },
  }
}

export function useUpdateWorkflowUiPrefs() {
  return useMutation({
    mutationFn: (payload: UpdateWorkflowUiPrefsDto) => updateWorkflowUiPrefsRequest(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workflowCardPrefs })
    },
  })
}
