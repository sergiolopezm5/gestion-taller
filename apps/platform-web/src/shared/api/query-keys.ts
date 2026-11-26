export type AuditFilters = {
  actorId?: string
  action?: string
  from?: string
  to?: string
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
}
