import { useQuery } from '@tanstack/react-query'
import { httpRequest } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'

export type Overview = {
  clients: Partial<Record<string, number>>
  instances: Partial<Record<string, number>>
  tenants: Partial<Record<string, number>>
  /** Registradas, activas o suspendidas, sin latido en 45 min. */
  instancesWithoutContact?: number
  openAlerts?: number
  /** Dedicadas y talleres de la SaaS elegibles que aún no tienen licencia. */
  withoutLicense?: { dedicatedInstances: number; saasTenants: number }
}

export function useOverview() {
  return useQuery({ queryKey: queryKeys.overview.all, queryFn: () => httpRequest<Overview>('/overview') })
}
