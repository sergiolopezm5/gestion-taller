import { httpRequest } from '@/shared/api/http-client'
import { toQuery, type Paged } from '@/shared/api/pagination'
import type { InventoryFilters } from '@/shared/api/query-keys'
import type { Client, ClientDetail, ClientInput, ClientSaveResult } from '@/features/clients/model/types'

export function listClients(filters: InventoryFilters) {
  const query = toQuery({ search: filters.search, status: filters.status, page: filters.page, pageSize: filters.pageSize })
  return httpRequest<Paged<Client>>(`/clients?${query}`)
}

export function getClient(id: string) {
  return httpRequest<ClientDetail>(`/clients/${encodeURIComponent(id)}`)
}

/** Acepta tanto `{...cliente, duplicateTaxId}` como `{client, duplicateTaxId}`. */
function normalizeSave(raw: ClientSaveResult | { client: Client; duplicateTaxId?: boolean }): ClientSaveResult {
  if ('client' in raw && raw.client) return { ...raw.client, duplicateTaxId: raw.duplicateTaxId }
  return raw as ClientSaveResult
}

export async function createClient(input: ClientInput) {
  return normalizeSave(await httpRequest('/clients', { method: 'POST', body: input }))
}

export async function updateClient(input: { id: string; data: ClientInput }) {
  return normalizeSave(
    await httpRequest(`/clients/${encodeURIComponent(input.id)}`, { method: 'PATCH', body: input.data }),
  )
}

export function deleteClient(input: { id: string; reason: string }) {
  return httpRequest<unknown>(`/clients/${encodeURIComponent(input.id)}/delete`, {
    method: 'POST',
    body: { reason: input.reason },
  })
}
