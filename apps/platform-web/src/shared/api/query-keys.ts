export type AuditFilters = {
  actorId?: string
  action?: string
  from?: string
  to?: string
  page: number
  pageSize: number
}

export type InventoryFilters = {
  search?: string
  status?: string
  type?: string
  clientId?: string
  page: number
  pageSize: number
}

export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
  },
  team: {
    all: ['team'] as const,
    list: () => ['team', 'list'] as const,
  },
  audit: {
    all: ['audit'] as const,
    list: (filters: AuditFilters) => ['audit', 'list', filters] as const,
  },
  overview: {
    all: ['overview'] as const,
  },
  clients: {
    all: ['clients'] as const,
    list: (filters: InventoryFilters) => ['clients', 'list', filters] as const,
    detail: (id: string) => ['clients', 'detail', id] as const,
  },
  instances: {
    all: ['instances'] as const,
    list: (filters: InventoryFilters) => ['instances', 'list', filters] as const,
    detail: (id: string) => ['instances', 'detail', id] as const,
    /** Bajo el prefijo `instances`: `invalidateInventory` también las refresca. */
    alerts: (id: string, includeResolved: boolean) => ['instances', 'alerts', id, { includeResolved }] as const,
  },
  tenants: {
    all: ['tenants'] as const,
    list: (instanceId: string, filters: InventoryFilters) => ['tenants', 'list', instanceId, filters] as const,
    detail: (instanceId: string, id: string) => ['tenants', 'detail', instanceId, id] as const,
  },
  plans: {
    all: ['plans'] as const,
    list: () => ['plans', 'list'] as const,
  },
  licenses: {
    all: ['licenses'] as const,
    instance: (instanceId: string) => ['licenses', 'instance', instanceId] as const,
    tenant: (instanceId: string, id: string) => ['licenses', 'tenant', instanceId, id] as const,
  },
}
