import type { StatusMeta } from '@/shared/ui/status-badge'
import type { InstanceType, InstanceStatus } from '@/features/instances/model/types'
import type { ManagedTenantStatus } from '@/features/tenants/model/types'

export type ClientStatus = 'ACTIVE' | 'DELETED'

export const CLIENT_STATUS: Record<ClientStatus, StatusMeta> = {
  ACTIVE: { label: 'Activo', tone: 'success' },
  DELETED: { label: 'Dado de baja', tone: 'neutral' },
}

export type Client = {
  id: string
  name: string
  taxId: string | null
  contactName: string | null
  contactEmail: string | null
  contactPhone: string | null
  notes: string | null
  status: ClientStatus
  statusReason: string | null
  deletedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ClientInstanceSummary = { id: string; name: string; type: InstanceType; status: InstanceStatus }
export type ClientTenantSummary = {
  id: string
  name: string
  instanceId: string
  instance?: { name: string }
  status: ManagedTenantStatus
}

export type ClientDetail = Client & {
  instances?: ClientInstanceSummary[]
  tenants?: ClientTenantSummary[]
}

export type ClientInput = {
  name: string
  taxId?: string | null
  contactName?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
  notes?: string | null
}

/** El alta y la edición devuelven el cliente y, además, si hay otro con el mismo NIF/CIF. */
export type ClientSaveResult = Client & { duplicateTaxId?: boolean }
