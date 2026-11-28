import type { LicenseInput, LicenseTarget, LicenseView } from '@/features/licenses/model/types'
import { httpRequest } from '@/shared/api/http-client'

export function licensePath(target: LicenseTarget) {
  const instance = `/instances/${encodeURIComponent(target.instanceId)}`
  return target.kind === 'instance'
    ? `${instance}/license`
    : `${instance}/tenants/${encodeURIComponent(target.tenantId)}/license`
}

export function getLicense(target: LicenseTarget) {
  return httpRequest<LicenseView>(licensePath(target))
}

export function putLicense(input: { target: LicenseTarget; data: LicenseInput }) {
  return httpRequest<LicenseView>(licensePath(input.target), { method: 'PUT', body: input.data })
}
