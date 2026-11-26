import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listAudit } from '@/features/audit/api/audit-api'
import { queryKeys, type AuditFilters } from '@/shared/api/query-keys'

export function useAuditList(filters: AuditFilters) {
  return useQuery({
    queryKey: queryKeys.audit.list(filters),
    queryFn: () => listAudit(filters),
    placeholderData: keepPreviousData,
  })
}
