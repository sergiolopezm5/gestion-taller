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
  /** Null en los talleres adoptados hasta que se asigna un dueño. */
  ownerEmail: string | null
  ownerActivated: boolean
  hasActivationCode: boolean
  activationCodeExpiresAt: string | null
  status: ManagedTenantStatus
  reportedActiveUsers?: number | null
  reportedAt?: string | null
  /** Lo informa la instancia: se pinta como texto. */
  reportedFeatures?: string[]
  statusReason: string | null
  statusChangedAt: string | null
  deletedAt: string | null
  createdAt: string
  updatedAt: string
}

export const FEATURE_LABEL: Record<string, string> = {
  plateLookup: 'Consulta de matrículas',
  aiEstimation: 'Presupuestos con IA',
  voiceAi: 'Asistente de voz con IA',
  fluidsLookup: 'Fluidos y capacidades por matrícula',
}

export const NO_OWNER_TEXT = 'Sin dueño asignado'

export type TenantAssignInput = { name: string; clientId: string; planId?: string }

export type TenantInput = { name: string; clientId: string; ownerEmail: string; planId?: string }
export type TenantCreated = { tenant: ManagedTenant; secret?: string }
