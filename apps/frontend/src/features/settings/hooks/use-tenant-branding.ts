import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/model/auth-store'
import { getAppearanceSettingsRequest } from '@/features/settings/api/settings-api'
import { queryKeys } from '@/shared/api/query-keys'
import { buildLogoUrl } from '@/shared/lib/app-branding'

/** Marca del taller. Comparte clave y función con `TenantAppearanceProvider`: una sola petición. */
export function useTenantBranding() {
  const { token, user } = useAuth()
  const tenantId = user?.tenantId
  const query = useQuery({
    queryKey: queryKeys.settingsAppearance(tenantId ?? ''),
    queryFn: getAppearanceSettingsRequest,
    enabled: Boolean(token && tenantId),
    staleTime: 5 * 60 * 1000,
  })
  const branding = query.data?.branding
  return { branding, logoUrl: buildLogoUrl(branding) }
}
