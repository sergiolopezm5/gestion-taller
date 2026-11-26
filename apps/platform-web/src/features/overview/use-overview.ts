import { useQuery } from '@tanstack/react-query'
import { httpRequest } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'

export type Overview = {
  clients: Partial<Record<string, number>>
  instances: Partial<Record<string, number>>
  tenants: Partial<Record<string, number>>
}

export function useOverview() {
  return useQuery({ queryKey: queryKeys.overview.all, queryFn: () => httpRequest<Overview>('/overview') })
}
