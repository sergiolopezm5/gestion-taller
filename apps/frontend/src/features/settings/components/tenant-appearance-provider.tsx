import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react'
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
import {
  applyBrandingLinks,
  getStoredBrandingSnapshot,
  removeBrandingLinks,
  subscribeBranding,
  writeStoredBranding,
} from '@/shared/lib/app-branding'
import { isAppMode } from '@/shared/pwa/display-mode'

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

  // Marca del taller en el <head> (D-251): con sesión siempre; sin sesión, solo en modo app con marca guardada.
  const storedBranding = useSyncExternalStore(subscribeBranding, getStoredBrandingSnapshot, () => null)
  const branding = appearanceQuery.data?.branding
  const brandColor = appearanceQuery.data?.brandColor
  const hasSession = Boolean(token && user)
  const waitingForSession = Boolean(token) && !user && isChecking

  useLayoutEffect(() => {
    if (waitingForSession) return
    if (hasSession) {
      if (!branding) return
      writeStoredBranding(branding)
      applyBrandingLinks(branding, brandColor)
      return
    }
    if (isAppMode() && storedBranding) applyBrandingLinks(storedBranding)
    else removeBrandingLinks()
  }, [branding, brandColor, hasSession, storedBranding, waitingForSession])

  return children
}
