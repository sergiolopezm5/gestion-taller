import { httpRequest } from '@/shared/api/http-client'

/** Contrato de T-0037 (`apps/backend/src/push/push.controller.ts`, spec §6.3). */

export type PushKind = 'ASSISTANT_APPROVAL_PENDING' | 'ASSISTANT_RESULT' | 'MECHANIC_ASSIGNMENT' | 'STATUS_TIME_ALERT'

export type PushConfig = { enabled: boolean; vapidPublicKey: string | null }

export type PushPreference = { kind: PushKind; enabled: boolean }

/** Nunca lleva el `endpoint` ni las claves. */
export type PushDevice = {
  id: string
  deviceLabel: string | null
  createdAt: string
  lastSuccessAt: string | null
  current: boolean
}

export type PushSubscriptionBody = { endpoint: string; keys: { p256dh: string; auth: string } }

export function getPushConfig() {
  return httpRequest<PushConfig>('/push/config')
}

export function postPushSubscription(body: PushSubscriptionBody) {
  return httpRequest<{ ok: true }>('/push/subscriptions', { method: 'POST', body })
}

export function deletePushSubscription(endpoint: string, signal?: AbortSignal) {
  return httpRequest<{ ok: true }>('/push/subscriptions', { method: 'DELETE', body: { endpoint }, signal })
}

export function listPushDevices(endpointHash: string | null) {
  const query = endpointHash ? `?endpointHash=${encodeURIComponent(endpointHash)}` : ''
  return httpRequest<PushDevice[]>(`/push/subscriptions${query}`)
}

export function removePushDevice(id: string) {
  return httpRequest<{ ok: true }>(`/push/subscriptions/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function removeAllPushDevices() {
  return httpRequest<{ ok: true }>('/push/subscriptions/all', { method: 'DELETE' })
}

export function getPushPreferences() {
  return httpRequest<PushPreference[]>('/push/preferences')
}

export function putPushPreferences(items: PushPreference[]) {
  return httpRequest<PushPreference[]>('/push/preferences', { method: 'PUT', body: { items } })
}

export function sendTestPush() {
  return httpRequest<{ sent: number }>('/push/test', { method: 'POST' })
}
