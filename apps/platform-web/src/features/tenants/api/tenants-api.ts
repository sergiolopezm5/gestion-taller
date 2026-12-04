import { httpRequest } from '@/shared/api/http-client'
import { toQuery, type Paged } from '@/shared/api/pagination'
import type { InventoryFilters } from '@/shared/api/query-keys'
import type { SecretResult } from '@/features/instances/model/types'
import type { ManagedTenant, TenantAssignInput, TenantCreated, TenantInput } from '@/features/tenants/model/types'
import type { LifecycleAction, LifecycleInput } from '@/shared/ui/lifecycle-actions'

const base = (instanceId: string) => `/instances/${encodeURIComponent(instanceId)}/tenants`
const path = (instanceId: string, id: string) => `${base(instanceId)}/${encodeURIComponent(id)}`

export function listTenants(instanceId: string, filters: InventoryFilters) {
  const query = toQuery({ search: filters.search, status: filters.status, page: filters.page, pageSize: filters.pageSize })
  return httpRequest<Paged<ManagedTenant>>(`${base(instanceId)}?${query}`)
}

export function getTenant(instanceId: string, id: string) {
  return httpRequest<ManagedTenant>(path(instanceId, id))
}

export function createTenant(input: { instanceId: string; data: TenantInput }) {
  return httpRequest<TenantCreated>(base(input.instanceId), { method: 'POST', body: input.data })
}

export function renameTenant(input: { instanceId: string; id: string; name: string }) {
  return httpRequest<ManagedTenant>(path(input.instanceId, input.id), { method: 'PATCH', body: { name: input.name } })
}

export function regenerateActivationCode(input: { instanceId: string; id: string }) {
  return httpRequest<SecretResult>(`${path(input.instanceId, input.id)}/activation-code`, { method: 'POST' })
}

export function transitionTenant(input: { instanceId: string; id: string; action: LifecycleAction } & LifecycleInput) {
  const { instanceId, id, action, ...body } = input
  return httpRequest<unknown>(`${path(instanceId, id)}/${action}`, { method: 'POST', body })
}

/** Asigna un taller adoptado: le pone nombre y cliente y pasa a ACTIVE. */
export function assignTenant(input: { instanceId: string; id: string; data: TenantAssignInput }) {
  return httpRequest<ManagedTenant>(`${path(input.instanceId, input.id)}/assign`, { method: 'POST', body: input.data })
}
