import type { WorkSlot } from '@/features/planning/model/types'

export type AgendaEventSource = 'INTERNAL' | 'ICLOUD'
export type AgendaEventType = 'WORK' | 'MEDICAL' | 'COURSE' | 'ABSENCE' | 'PERSONAL' | 'CLOSURE' | 'OTHER'

export type AgendaEvent = {
  id: string
  tenantId: string
  source: AgendaEventSource
  eventType: AgendaEventType
  blocksCapacity: boolean
  title: string
  notes: string | null
  startAt: string
  endAt: string
  allDay: boolean
  color: string | null
  userId: string | null
  bayId: string | null
  remoteCalendarId: string | null
  remoteUid: string | null
  remoteHref: string | null
  remoteEtag: string | null
  remoteUpdatedAt: string | null
  createdAt: string
  updatedAt: string
  remoteCalendar?: { id: string; displayName: string; color: string | null; integrationId: string } | null
  appointment?: { id: string; status: string; workOrderId: string | null; sourceCalendarEventId: string | null } | null
  user?: { id: string; displayName: string | null; email: string; calendarColor: string | null } | null
  bay?: { id: string; name: string } | null
}

export type UnifiedAgendaItem =
  | {
      kind: 'SLOT'
      id: string
      slotId: string
      title: string
      startAt: string
      endAt: string
      /** `true` en las visitas de solo día (franja «Día»). */
      allDay: boolean
      /** Día de una visita sin hora ('AAAA-MM-DD'). */
      scheduledDate?: string | null
      /** Tramos si la visita continúa tras un descanso (se dibuja por partes). */
      segments?: Array<{ start: string; end: string }> | null
      slot: WorkSlot
    }
  | {
      kind: 'AGENDA_EVENT'
      id: string
      agendaEventId: string
      title: string
      startAt: string
      endAt: string
      allDay: boolean
      blocksCapacity: boolean
      eventType: AgendaEventType
      source: AgendaEventSource
      event: AgendaEvent
    }

export type CreateAgendaEventDto = {
  title: string
  notes?: string | null
  startAt: string
  endAt: string
  allDay?: boolean
  eventType?: AgendaEventType
  blocksCapacity?: boolean
  color?: string | null
  userId?: string | null
  bayId?: string | null
}

export type UpdateAgendaEventDto = Partial<CreateAgendaEventDto>
