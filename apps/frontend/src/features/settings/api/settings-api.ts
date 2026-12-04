import { httpRequest } from '@/shared/api/http-client'
import type {
  LaborDefaults,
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

export function getLaborDefaultsRequest() {
  return httpRequest<LaborDefaults>('/settings/labor-defaults')
}
