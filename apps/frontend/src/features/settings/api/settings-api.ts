import { httpRequest } from '@/shared/api/http-client'
import type {
  TenantSettings,
  UpdateCompanySettingsDto,
  UpdateTenantSettingsDto,
} from '@/features/settings/model/types'

export function getSettingsRequest() {
  return httpRequest<TenantSettings>('/settings')
}

export function updateSettingsRequest(payload: UpdateTenantSettingsDto | UpdateCompanySettingsDto) {
  return httpRequest<TenantSettings>('/settings', {
    method: 'PUT',
    body: payload,
  })
}
