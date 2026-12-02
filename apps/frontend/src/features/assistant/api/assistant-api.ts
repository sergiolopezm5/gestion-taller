import { httpRequest } from '@/shared/api/http-client'
import type {
  AssistantCapabilities,
  AssistantDraft,
  AssistantSettings,
  CreateAudioDraftInput,
  CreateTextDraftInput,
  DraftListResponse,
  ListDraftsParams,
  LookupKind,
  LookupResponse,
  RedictateAudioInput,
  RedictateTextInput,
  SttTestResult,
  UpdateAssistantSettingsInput,
  UpdateDraftInput,
} from '@/features/assistant/model/types'

export function getCapabilitiesRequest() {
  return httpRequest<AssistantCapabilities>('/assistant/capabilities')
}

export function getAssistantSettingsRequest() {
  return httpRequest<AssistantSettings>('/assistant/settings')
}

export function updateAssistantSettingsRequest(payload: UpdateAssistantSettingsInput) {
  return httpRequest<AssistantSettings>('/assistant/settings', { method: 'PATCH', body: payload })
}

export function testAssistantSettingsRequest() {
  return httpRequest<SttTestResult>('/assistant/settings/test', { method: 'POST' })
}

export function createTextDraftRequest(payload: CreateTextDraftInput) {
  return httpRequest<AssistantDraft>('/assistant/drafts', { method: 'POST', body: payload })
}

/** Multipart: campo `audio` y, opcional, `contextWorkOrderId`. Con audio no se manda `text`. */
export function createAudioDraftRequest({ audio, fileName, contextWorkOrderId }: CreateAudioDraftInput) {
  const form = new FormData()
  form.append('audio', audio, fileName)
  if (contextWorkOrderId) form.append('contextWorkOrderId', contextWorkOrderId)
  return httpRequest<AssistantDraft>('/assistant/drafts', { method: 'POST', body: form })
}

export function getDraftRequest(id: string) {
  return httpRequest<AssistantDraft>(`/assistant/drafts/${id}`)
}

export function updateDraftRequest(id: string, payload: UpdateDraftInput) {
  return httpRequest<AssistantDraft>(`/assistant/drafts/${id}`, { method: 'PATCH', body: payload })
}

export function confirmDraftRequest(id: string) {
  return httpRequest<AssistantDraft>(`/assistant/drafts/${id}/confirm`, { method: 'POST' })
}

export function discardDraftRequest(id: string) {
  return httpRequest<AssistantDraft>(`/assistant/drafts/${id}/discard`, { method: 'POST' })
}

/** "Volver a hablar" con texto (escrito o dictado del navegador). */
export function redictateTextRequest(id: string, { revision, text, source }: RedictateTextInput) {
  return httpRequest<AssistantDraft>(`/assistant/drafts/${id}/redictate`, {
    method: 'POST',
    body: { revision, text, source },
  })
}

/** "Volver a hablar" con audio: multipart con `audio` y `revision`. */
export function redictateAudioRequest(id: string, { revision, audio, fileName }: RedictateAudioInput) {
  const form = new FormData()
  form.append('audio', audio, fileName)
  form.append('revision', String(revision))
  return httpRequest<AssistantDraft>(`/assistant/drafts/${id}/redictate`, { method: 'POST', body: form })
}

export function listDraftsRequest({ scope, status, page, pageSize }: ListDraftsParams) {
  const search = new URLSearchParams({ scope })
  if (status) search.set('status', status)
  if (page) search.set('page', String(page))
  if (pageSize) search.set('pageSize', String(pageSize))
  return httpRequest<DraftListResponse>(`/assistant/drafts?${search.toString()}`)
}

export function approveDraftRequest(id: string) {
  return httpRequest<AssistantDraft>(`/assistant/drafts/${id}/approve`, { method: 'POST' })
}

export function rejectDraftRequest(id: string, reason?: string) {
  return httpRequest<AssistantDraft>(`/assistant/drafts/${id}/reject`, {
    method: 'POST',
    body: reason ? { reason } : {},
  })
}

/** Búsqueda en servidor para las dudas (OT o vehículos). `q` admite hasta 80 caracteres. */
export function lookupRequest(kind: LookupKind, q: string, pageSize: number) {
  const search = new URLSearchParams({ pageSize: String(pageSize) })
  if (q) search.set('q', q.slice(0, 80))
  return httpRequest<LookupResponse>(`/assistant/lookup/${kind}?${search.toString()}`)
}
