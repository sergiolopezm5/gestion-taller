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

export function updateIntegrationSettingsRequest(payload: {
  plateLookupEnabled?: boolean
  fluidsLookupEnabled?: boolean
}) {
  return httpRequest<TenantSettings>('/settings', {
    method: 'PUT',
    body: payload,
  })
}

export function getLaborDefaultsRequest() {
  return httpRequest<LaborDefaults>('/settings/labor-defaults')
}

export function uploadLogoRequest(file: File) {
  const body = new FormData()
  body.append('logo', file)
  return httpRequest<{ logoVersion: number }>('/settings/logo', { method: 'PUT', body })
}

export function deleteLogoRequest() {
  return httpRequest<{ logoVersion: number }>('/settings/logo', { method: 'DELETE' })
}

export function updateBrandingRequest(payload: { appShortName: string | null }) {
  return httpRequest<{ appShortName: string | null }>('/settings/branding', {
    method: 'PATCH',
    body: payload,
  })
}
