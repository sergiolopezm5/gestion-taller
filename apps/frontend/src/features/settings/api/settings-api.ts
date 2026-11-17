import { httpRequest } from '@/shared/api/http-client'
import type {
  TenantAppearance,
  TenantSettings,
  UpdateAppearanceSettingsDto,
  UpdateCompanySettingsDto,
  UpdatePlanningSettingsDto,
  UpdateTenantSettingsDto,
} from '@/features/settings/model/types'

export function getSettingsRequest() {
  return httpRequest<TenantSettings>('/settings')
}

export function getAppearanceSettingsRequest() {
  return httpRequest<TenantAppearance>('/settings/appearance')
}

export function updateSettingsRequest(
  payload:
    | UpdateTenantSettingsDto
    | UpdateCompanySettingsDto
    | UpdateAppearanceSettingsDto
    | UpdatePlanningSettingsDto,
) {
  return httpRequest<TenantSettings>('/settings', {
    method: 'PUT',
    body: payload,
  })
}

export function updateIntegrationSettingsRequest(payload: { plateLookupEnabled: boolean }) {
  return httpRequest<TenantSettings>('/settings', {
    method: 'PUT',
    body: payload,
  })
}

// Solo para SUPERADMIN — temporal hasta que exista el panel SaaS externo
export function adminUpdateTenantFeaturesRequest(
  tenantId: string,
  payload: { plateLookupAllowed: boolean },
) {
  return httpRequest<{ tenantId: string; plateLookupAllowed: boolean; plateLookupEnabled: boolean }>(
    `/admin/tenants/${tenantId}/features`,
    { method: 'PATCH', body: payload },
  )
}
