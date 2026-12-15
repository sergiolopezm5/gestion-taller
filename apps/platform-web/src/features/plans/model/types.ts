import { FEATURE_LABEL } from '@/features/tenants/model/types'

/** Catálogo de features del contrato v1. Una clave nueva del servidor se muestra tal cual. */
export const FEATURE_CATALOG = ['plateLookup', 'aiEstimation', 'voiceAi', 'fluidsLookup'] as const
export type FeatureKey = (typeof FEATURE_CATALOG)[number]

export function featureLabel(key: string): string {
  return Object.hasOwn(FEATURE_LABEL, key) ? FEATURE_LABEL[key] : key
}

export type Plan = {
  id: string
  code: string
  name: string
  features: string[]
  maxUsers: number | null
  maxTenants: number | null
  active: boolean
  isDefault: boolean
  licenseCount: number
  createdAt: string
  updatedAt: string
}

export type PlanCreateInput = {
  code: string
  name: string
  features: string[]
  maxUsers?: number
  maxTenants?: number
  isDefault?: boolean
}

export type PlanEditInput = {
  name?: string
  features?: string[]
  maxUsers?: number | null
  maxTenants?: number | null
  isDefault?: boolean
}

export const PLAN_CODE_PATTERN = /^[A-Z0-9_]{2,32}$/
export const LIMIT_MAX = 1_000_000

export function limitText(value: number | null): string {
  return value === null ? 'Sin límite' : String(value)
}
