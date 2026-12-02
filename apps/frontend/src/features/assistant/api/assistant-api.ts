import { httpRequest } from '@/shared/api/http-client'
import type {
  AssistantCapabilities,
  AssistantDraft,
  AssistantSettings,
  CreateAudioDraftInput,
  CreateTextDraftInput,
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
