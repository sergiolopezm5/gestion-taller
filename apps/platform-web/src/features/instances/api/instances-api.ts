import { httpRequest } from '@/shared/api/http-client'
import { toQuery, type Paged } from '@/shared/api/pagination'
import type { InventoryFilters } from '@/shared/api/query-keys'
import type {
  DedicatedInstanceInput,
  Instance,
  InstanceCreated,
  InstanceAlert,
  InstanceEditInput,
  KeyRevokeInput,
  KeyRevokeResult,
  SaasInstanceInput,
  SecretResult,
} from '@/features/instances/model/types'
import type { LifecycleAction, LifecycleInput } from '@/shared/ui/lifecycle-actions'

const path = (id: string) => `/instances/${encodeURIComponent(id)}`

export function listInstances(filters: InventoryFilters) {
  const query = toQuery({
    search: filters.search,
    status: filters.status,
    type: filters.type,
    clientId: filters.clientId,
    page: filters.page,
    pageSize: filters.pageSize,
  })
  return httpRequest<Paged<Instance>>(`/instances?${query}`)
}

export function getInstance(id: string) {
  return httpRequest<Instance>(path(id))
}

export function createDedicatedInstance(input: DedicatedInstanceInput) {
  return httpRequest<InstanceCreated>('/instances', { method: 'POST', body: input })
}

export function createSaasInstance(input: SaasInstanceInput) {
  return httpRequest<InstanceCreated>('/instances/saas', { method: 'POST', body: input })
}

export function updateInstance(input: { id: string; data: InstanceEditInput }) {
  return httpRequest<Instance>(path(input.id), { method: 'PATCH', body: input.data })
}

export function regenerateRegistrationToken(id: string) {
  return httpRequest<SecretResult>(`${path(id)}/registration-token`, { method: 'POST' })
}

export function transitionInstance(input: { id: string; action: LifecycleAction } & LifecycleInput) {
  const { id, action, ...body } = input
  return httpRequest<unknown>(`${path(id)}/${action}`, { method: 'POST', body })
}

/** Sin `includeResolved` solo las abiertas; con él, todas (abiertas y resueltas). */
export function listAlerts(id: string, includeResolved: boolean) {
  return httpRequest<InstanceAlert[]>(`${path(id)}/alerts${includeResolved ? '' : '?open=true'}`)
}

export function resolveAlert(input: { id: string; alertId: string }) {
  return httpRequest<InstanceAlert>(`${path(input.id)}/alerts/${encodeURIComponent(input.alertId)}/resolve`, {
    method: 'POST',
  })
}

export function requestKeyRotation(input: { id: string; reason: string }) {
  return httpRequest<Instance>(`${path(input.id)}/key/rotation`, { method: 'POST', body: { reason: input.reason } })
}

/** Revoca la clave (o, sin clave, solo emite token) y devuelve el token de registro nuevo una vez. */
export function revokeKey(input: { id: string } & KeyRevokeInput) {
  const { id, ...body } = input
  return httpRequest<KeyRevokeResult>(`${path(id)}/key/revoke`, { method: 'POST', body })
}
