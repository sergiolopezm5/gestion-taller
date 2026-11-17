import { useLayoutEffect, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/model/auth-store'
import { getAppearanceSettingsRequest } from '@/features/settings/api/settings-api'
import {
  DEFAULT_APPEARANCE,
  applyAppearanceTheme,
  cacheTenantAppearance,
  readActiveAppearance,
  readTenantAppearance,
  resetAppearanceTheme,
} from '@/features/settings/lib/appearance-theme'
import { queryKeys } from '@/shared/api/query-keys'

export function TenantAppearanceProvider({ children }: { children: ReactNode }) {
  const { token, user, isChecking } = useAuth()
  const tenantId = user?.tenantId
  const appearanceQuery = useQuery({
    queryKey: queryKeys.settingsAppearance(tenantId ?? ''),
    queryFn: getAppearanceSettingsRequest,
    enabled: Boolean(token && tenantId),
    staleTime: 5 * 60 * 1000,
  })

  useLayoutEffect(() => {
    if (!token || (!isChecking && !user)) {
      resetAppearanceTheme()
      return
    }

    if (!tenantId) {
      applyAppearanceTheme(readActiveAppearance() ?? DEFAULT_APPEARANCE)
      return
    }

    applyAppearanceTheme(readTenantAppearance(tenantId) ?? DEFAULT_APPEARANCE)
  }, [isChecking, tenantId, token, user])

  useLayoutEffect(() => {
    if (!tenantId || !appearanceQuery.data) return

    applyAppearanceTheme(appearanceQuery.data)
    cacheTenantAppearance(tenantId, appearanceQuery.data)
  }, [appearanceQuery.data, tenantId])

  return children
}
