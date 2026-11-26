export type AuditEvent = {
  id: string
  createdAt: string
  action: string
  actorId: string | null
  actor: { id: string; email: string; name: string } | null
  entityType: string | null
  entityId: string | null
  before?: unknown
  after?: unknown
  ip: string | null
  userAgent: string | null
}

export type AuditPage = {
  items: AuditEvent[]
  total: number
  page: number
  pageSize: number
}
