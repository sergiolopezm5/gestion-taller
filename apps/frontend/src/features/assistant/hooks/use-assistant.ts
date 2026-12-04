import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  approveDraftRequest,
  confirmDraftRequest,
  createAudioDraftRequest,
  createTextDraftRequest,
  discardDraftRequest,
  getAssistantSettingsRequest,
  getCapabilitiesRequest,
  listDraftsRequest,
  redictateAudioRequest,
  redictateTextRequest,
  rejectDraftRequest,
  testAssistantSettingsRequest,
  updateAssistantSettingsRequest,
  updateDraftRequest,
} from '@/features/assistant/api/assistant-api'
import type {
  AssistantDraft,
  ListDraftsParams,
  RedictateAudioInput,
  RedictateTextInput,
  UpdateDraftInput,
} from '@/features/assistant/model/types'
import { isAppointmentAction } from '@/features/assistant/lib/draft-rules'
import { invalidatePlanning } from '@/features/planning/hooks/use-planning'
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

/**
 * Aplicar un borrador (confirmar o aprobar) toca fichajes, trabajos, mano de obra, piezas y, al
 * crear una OT, las listas de órdenes y el workflow. Se invalida por prefijo, más las listas de
 * la bandeja y su contador.
 */
function invalidateAfterApply(queryClient: QueryClient, draft: AssistantDraft) {
  queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft)
  for (const queryKey of [
    queryKeys.timeEntriesAll,
    queryKeys.workOrderServicesAll,
    queryKeys.workOrderDetailAll,
    queryKeys.workOrderLaborsAll,
    queryKeys.workOrderServiceLaborsAll,
    queryKeys.workOrderPartsAll,
    queryKeys.workOrdersAll,
    queryKeys.workflowBoardAll,
    queryKeys.shopDayAll,
    queryKeys.assistantDraftsAll,
    queryKeys.assistantPendingCount,
  ]) {
    void queryClient.invalidateQueries({ queryKey })
  }
  // Una cita creada o cambiada mueve la agenda, la capacidad y los huecos libres.
  if (draft.actions.some((action) => isAppointmentAction(action))) {
    void invalidatePlanning()
    for (const prefix of ['schedule-slots', 'schedule-availability']) {
      void queryClient.invalidateQueries({ queryKey: [prefix] })
    }
  }
}

export function useConfirmDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => confirmDraftRequest(id),
    onSuccess: (draft: AssistantDraft) => invalidateAfterApply(queryClient, draft),
  })
}

export function useApproveDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => approveDraftRequest(id),
    onSuccess: (draft: AssistantDraft) => invalidateAfterApply(queryClient, draft),
  })
}

export function useRejectDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => rejectDraftRequest(id, reason),
    onSuccess: (draft: AssistantDraft) => {
      queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft)
      void queryClient.invalidateQueries({ queryKey: queryKeys.assistantDraftsAll })
      void queryClient.invalidateQueries({ queryKey: queryKeys.assistantPendingCount })
    },
  })
}

export function useRedictateText() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & RedictateTextInput) => redictateTextRequest(id, payload),
    onSuccess: (draft) => queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft),
  })
}

export function useRedictateAudio() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & RedictateAudioInput) => redictateAudioRequest(id, payload),
    onSuccess: (draft) => queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft),
  })
}

/** Bandeja: «Mis borradores» (cualquier rol) o «Por aprobar» (solo ADMIN/SUPERADMIN). */
export function useDraftList(params: ListDraftsParams, enabled = true) {
  return useQuery({
    queryKey: queryKeys.assistantDrafts(params),
    queryFn: () => listDraftsRequest(params),
    enabled,
    retry: false,
  })
}

const PENDING_COUNT_PARAMS: ListDraftsParams = { scope: 'approval', status: 'PENDING_APPROVAL', pageSize: 1 }

/** Contador del menú: una consulta ligera, sin sondeo agresivo (al volver a la pestaña y cada 5 min). */
export function usePendingApprovalCount(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.assistantPendingCount,
    queryFn: () => listDraftsRequest(PENDING_COUNT_PARAMS),
    select: (data) => data.total,
    enabled,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: 5 * 60_000,
  })
}

export function useDiscardDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => discardDraftRequest(id),
    onSuccess: (draft: AssistantDraft) => {
      queryClient.setQueryData(queryKeys.assistantDraft(draft.id), draft)
      void queryClient.invalidateQueries({ queryKey: queryKeys.assistantDraftsAll })
      void queryClient.invalidateQueries({ queryKey: queryKeys.assistantPendingCount })
    },
  })
}
