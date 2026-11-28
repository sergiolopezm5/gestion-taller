export type FeatureSource = 'plan' | 'override'

export type LicenseView = {
  eligible: boolean
  ineligibleReason: string | null
  license: null | {
    id: string
    scope: 'INSTANCE' | 'TENANT'
    plan: { id: string; code: string; name: string; active: boolean }
    featureOverrides: Record<string, boolean>
    features: Record<string, { value: boolean; source: FeatureSource }>
    createdAt: string
    updatedAt: string
  }
}

export type LicenseTarget =
  | { kind: 'instance'; instanceId: string }
  | { kind: 'tenant'; instanceId: string; tenantId: string }

export type LicenseInput = {
  planId: string
  featureOverrides: Record<string, boolean>
  reason: string
}

export const SOURCE_LABEL: Record<FeatureSource, string> = { plan: 'del plan', override: 'sobrescrita' }

/** Valor ya conocido del servidor para el motivo "usa la licencia de la instancia". */
export const TENANT_USES_INSTANCE_LICENSE = 'Este taller usa la licencia de la instancia dedicada.'
