import type { StatusMeta } from '@/shared/ui/status-badge'

export type ManagedTenantStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DELETED' | 'ADOPTED'

export const TENANT_STATUS: Record<ManagedTenantStatus, StatusMeta> = {
  PENDING: { label: 'Pendiente de activar', tone: 'info' },
  ACTIVE: { label: 'Activo', tone: 'success' },
  SUSPENDED: { label: 'Suspendido', tone: 'warning' },
  DELETED: { label: 'Dado de baja', tone: 'neutral' },
  ADOPTED: { label: 'Adoptado', tone: 'neutral' },
}

export type ManagedTenant = {
  id: string
  instanceId: string
  clientId: string | null
  client?: { id: string; name: string } | null
  name: string
  platformRef: string
  ownerEmail: string
  ownerActivated: boolean
  hasActivationCode: boolean
  activationCodeExpiresAt: string | null
  status: ManagedTenantStatus
  reportedActiveUsers?: number | null
  reportedAt?: string | null
  statusReason: string | null
  statusChangedAt: string | null
  deletedAt: string | null
  createdAt: string
  updatedAt: string
}

export type TenantInput = { name: string; clientId: string; ownerEmail: string }
export type TenantCreated = { tenant: ManagedTenant; secret?: string }
