import type { StatusMeta } from '@/shared/ui/status-badge'

export type InstanceType = 'SAAS' | 'DEDICATED'
export type InstanceStatus = 'PENDING_REGISTRATION' | 'ACTIVE' | 'SUSPENDED' | 'DELETED'

export const INSTANCE_STATUS: Record<InstanceStatus, StatusMeta> = {
  PENDING_REGISTRATION: { label: 'Pendiente de registro', tone: 'info' },
  ACTIVE: { label: 'Activa', tone: 'success' },
  SUSPENDED: { label: 'Suspendida', tone: 'warning' },
  DELETED: { label: 'Dada de baja', tone: 'neutral' },
}

export const INSTANCE_TYPE_LABEL: Record<InstanceType, string> = {
  SAAS: 'SaaS',
  DEDICATED: 'Dedicada',
}

export type Instance = {
  id: string
  name: string
  type: InstanceType
  status: InstanceStatus
  clientId: string | null
  client?: { id: string; name: string } | null
  timezone: string
  updateDeadlineDays: number
  updateWindow: string
  hasRegistrationToken: boolean
  registrationTokenExpiresAt: string | null
  currentVersion?: string | null
  lastContactAt?: string | null
  statusReason: string | null
  statusChangedAt: string | null
  deletedAt: string | null
  createdAt: string
  updatedAt: string
}

export type DedicatedInstanceInput = {
  name: string
  clientId: string
  timezone?: string
  updateDeadlineDays?: number
  updateWindow?: string
}

export type SaasInstanceInput = Omit<DedicatedInstanceInput, 'clientId'>

export type InstanceEditInput = {
  name?: string
  timezone?: string
  updateDeadlineDays?: number
  updateWindow?: string
}

export type InstanceCreated = { instance: Instance; secret?: string }
export type SecretResult = { secret: string; expiresAt: string }

export const UPDATE_WINDOW_PATTERN = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/

export function isValidUpdateWindow(value: string): boolean {
  if (!UPDATE_WINDOW_PATTERN.test(value)) return false
  const [start, end] = value.split('-')
  return start !== end
}
