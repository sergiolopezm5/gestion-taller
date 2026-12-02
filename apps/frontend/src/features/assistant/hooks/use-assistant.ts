import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  confirmDraftRequest,
  createAudioDraftRequest,
  createTextDraftRequest,
  discardDraftRequest,
  getAssistantSettingsRequest,
  getCapabilitiesRequest,
  testAssistantSettingsRequest,
  updateAssistantSettingsRequest,
  updateDraftRequest,
} from '@/features/assistant/api/assistant-api'
import type { AssistantDraft, UpdateDraftInput } from '@/features/assistant/model/types'
import { queryKeys } from '@/shared/api/query-keys'

/** Capacidades del rol y del taller. Si falla o `enabled` es falso, no se muestra ningún botón. */
export function useAssistantCapabilities() {
  return useQuery({
    queryKey: queryKeys.assistantCapabilities,
    queryFn: getCapabilitiesRequest,
    staleTime: 60_000,
    retry: false,
  })
}

/** ¿Se muestra el asistente? Solo con `enabled`; si la consulta falla, queda oculto. */
export function useAssistantEnabled(): boolean {
  return useAssistantCapabilities().data?.enabled === true
}

export function useAssistantSettings() {
  return useQuery({
    queryKey: queryKeys.assistantSettings,
    queryFn: getAssistantSettingsRequest,
  })
}

export function useUpdateAssistantSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: updateAssistantSettingsRequest,
    onSuccess: (settings) => {
      queryClient.setQueryData(queryKeys.assistantSettings, settings)
      // Cambian los botones (activar/desactivar) y el modo de entrada (proveedor, clave).
      void queryClient.invalidateQueries({ queryKey: queryKeys.assistantCapabilities })
    },
  })
}

export function useTestAssistantSettings() {
  return useMutation({ mutationFn: testAssistantSettingsRequest })
}

export function useCreateTextDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createTextDraftRequest,
    onSuccess: (draft) => queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft),
  })
}

export function useCreateAudioDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createAudioDraftRequest,
    onSuccess: (draft) => queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft),
  })
}

export function useUpdateDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & UpdateDraftInput) => updateDraftRequest(id, payload),
    onSuccess: (draft) => queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft),
  })
}

/** Aplicar un fichaje cambia fichajes, trabajos y "Mis trabajos": se invalida por prefijo. */
export function useConfirmDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => confirmDraftRequest(id),
    onSuccess: (draft: AssistantDraft) => {
      queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft)
      for (const queryKey of [
        queryKeys.timeEntriesAll,
        queryKeys.workOrderServicesAll,
        queryKeys.workOrderDetailAll,
        queryKeys.shopDayAll,
      ]) {
        void queryClient.invalidateQueries({ queryKey })
      }
    },
  })
}

export function useDiscardDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => discardDraftRequest(id),
    onSuccess: (draft: AssistantDraft) => queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft),
  })
}
