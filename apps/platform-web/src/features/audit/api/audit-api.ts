import { httpRequest } from '@/shared/api/http-client'
import type { AuditFilters } from '@/shared/api/query-keys'
import type { AuditPage } from '@/features/audit/model/types'

export function listAudit(filters: AuditFilters) {
  const params = new URLSearchParams()
  if (filters.actorId) params.set('actorId', filters.actorId)
  if (filters.action) params.set('action', filters.action)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  params.set('page', String(filters.page))
  params.set('pageSize', String(filters.pageSize))
  return httpRequest<AuditPage>(`/audit?${params.toString()}`)
}
