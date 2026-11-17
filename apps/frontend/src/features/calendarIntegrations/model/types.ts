import type { AgendaEventType } from '@/features/agenda/model/types'

export type CalendarIntegrationProvider = 'ICLOUD'
export type CalendarIntegrationStatus = 'CONNECTED' | 'ERROR' | 'DISABLED'

export type CalendarIntegrationCalendar = {
  id: string
  tenantId: string
  integrationId: string
  remoteHref: string
  displayName: string
  color: string | null
  isEnabled: boolean
  syncToken: string | null
  lastSyncedAt: string | null
  createdAt: string
  updatedAt: string
}

export type CalendarIntegration = {
  id: string
  tenantId: string
  provider: CalendarIntegrationProvider
  username: string
  status: CalendarIntegrationStatus
  lastSyncAt: string | null
  lastError: string | null
  createdAt: string
  updatedAt: string
  calendars: CalendarIntegrationCalendar[]
  /** Eventos de solo lectura que dejó la sincronización antigua. */
  syncedEvents?: number
}

export type ConnectIcloudDto = {
  username: string
  appSpecificPassword: string
}

export type CalendarImportSource = 'ICLOUD' | 'FILE'
export type CalendarImportKind = 'APPOINTMENT' | 'EVENT'

export type CalendarImportPreviewRequest = {
  source: CalendarImportSource
  calendarIds?: string[]
  icsText?: string
  /** YYYY-MM-DD (fecha local del taller). */
  from: string
  to: string
}

export type CalendarImportPreviewRow = {
  key: string
  uid: string
  calendarName: string
  title: string
  description: string | null
  location: string | null
  startAt: string
  endAt: string
  allDay: boolean
  isRecurring: boolean
  isPast: boolean
  alreadyImported: boolean
  suggestion: {
    kind: CalendarImportKind
    eventType: AgendaEventType
    blocksCapacity: boolean
    confidence: 'high' | 'medium' | 'low'
  }
  plate: string | null
  phone: string | null
  vehicle: { id: string; plate: string; label: string | null; customerId: string } | null
  customer: { id: string; name: string } | null
}

export type CalendarImportPreview = {
  timeZone: string
  total: number
  truncated: boolean
  rows: CalendarImportPreviewRow[]
  summary: { appointments: number; events: number; alreadyImported: number }
}

export type CalendarImportApplyRow = {
  key: string
  uid?: string
  kind: CalendarImportKind
  title: string
  notes?: string | null
  startAt: string
  endAt: string
  allDay: boolean
  eventType?: AgendaEventType
  blocksCapacity?: boolean
  userId?: string | null
  vehicleId?: string | null
  customerId?: string | null
  plateText?: string | null
  phone?: string | null
}

export type CalendarImportResult = {
  appointments: number
  events: number
  skipped: number
  errors: Array<{ key: string; title: string; message: string }>
}

export type CalendarDisconnectResult = {
  disconnected: boolean
  deletedSyncedEvents: number
  keptAppointments: number
}
