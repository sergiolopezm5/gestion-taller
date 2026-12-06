import type { EventInput } from '@fullcalendar/core'
import type { UnifiedAgendaItem } from '@/features/agenda/model/types'
import type { WorkSlot } from '@/features/planning/model/types'
import { formatDurationShort, isDayOnly } from '@/shared/lib/date-time'

export type AgendaItemKind = 'appointment' | 'workorder' | 'absence' | 'closure' | 'event' | 'imported'

/** Cita cuyo vehículo todavía no ha llegado al taller. */
export function isAwaitingArrival(slot: WorkSlot) {
  return slot.appointment?.status === 'SCHEDULED' || slot.appointment?.status === 'CONFIRMED'
}

/** Clasifica un slot: cita por llegar o trabajo de una OT. */
export function slotKind(slot: WorkSlot): AgendaItemKind {
  return isAwaitingArrival(slot) ? 'appointment' : 'workorder'
}

export function itemKind(item: UnifiedAgendaItem): AgendaItemKind {
  if (item.kind === 'SLOT') return slotKind(item.slot)
  if (item.event.source === 'ICLOUD') return 'imported'
  if (item.event.eventType === 'CLOSURE') return 'closure'
  if (item.event.eventType === 'ABSENCE' || item.event.userId || item.event.bayId) return 'absence'
  return 'event'
}

export function slotIsEditable(slot: WorkSlot) {
  return slot.status === 'PLANNED'
}

/** Elemento de agenda para abrir la ficha de una visita (también sin fecha, que no sale en el calendario). */
export function slotToAgendaItem(slot: WorkSlot): UnifiedAgendaItem {
  const dayOnly = isDayOnly(slot)
  return {
    kind: 'SLOT',
    id: `slot:${slot.id}`,
    slotId: slot.id,
    title: slot.label,
    startAt: slot.startAt ?? '',
    endAt: slot.endAt ?? '',
    allDay: dayOnly,
    ...(dayOnly ? { scheduledDate: slot.scheduledDate } : {}),
    slot,
  }
}

/** La visita es de solo día (franja «Día»): se decide por `timing`, nunca por `startAt`. */
export function isDayOnlyItem(item: UnifiedAgendaItem) {
  return item.kind === 'SLOT' && isDayOnly(item.slot)
}

/** Día local `AAAA-MM-DD` de un ítem de solo día. */
export function dayOnlyDate(item: UnifiedAgendaItem) {
  return item.kind === 'SLOT' ? (item.scheduledDate ?? item.slot.scheduledDate ?? '') : ''
}

/**
 * Eventos de FullCalendar de un elemento de la agenda. Una visita que continúa
 * tras el descanso se dibuja como varios bloques enlazados (mismo `groupId`: se
 * arrastran juntos) para no tapar la comida.
 */
export function toCalendarEvents(
  item: UnifiedAgendaItem,
  canEdit: boolean,
  unscheduledByOwner: Map<string, number> = new Map(),
): EventInput[] {
  const kind = itemKind(item)
  const classNames = [`fc-agenda--${kind}`]
  if (item.kind === 'SLOT') {
    const slot = item.slot
    if (slot.status === 'DONE') classNames.push('fc-agenda--done')
    if (slot.status === 'IN_PROGRESS') classNames.push('fc-agenda--running')
    if (slot.workOrder?.priority === 'URGENT' || slot.workOrder?.priority === 'HIGH') classNames.push('fc-agenda--priority')
    const pending = unscheduledByOwner.get(slot.appointmentId ?? '') ?? unscheduledByOwner.get(slot.workOrderId ?? '') ?? 0
    const title = pending > 0 ? `${slot.label} · +${pending} sin fecha` : slot.label
    const editable = canEdit && slotIsEditable(slot)
    if (isDayOnly(slot)) {
      // Franja «Día»: sin hora, con la duración en el título (cuenta en la carga del día).
      return [
        {
          id: item.id,
          title: `${title} · ${formatDurationShort(slot.durationMinutes)}`,
          start: dayOnlyDate(item),
          allDay: true,
          classNames: [...classNames, 'fc-agenda--day-only'],
          editable,
          durationEditable: false,
          extendedProps: { item, segmentIndex: 0 },
        },
      ]
    }
    const segments = item.segments && item.segments.length > 1 ? item.segments : null
    if (!segments) {
      return [
        {
          id: item.id,
          title,
          start: item.startAt,
          end: item.endAt,
          classNames,
          editable,
          durationEditable: editable,
          backgroundColor: slot.mechanic?.color ?? undefined,
          extendedProps: { item, segmentIndex: 0 },
        },
      ]
    }
    return segments.map((segment, index) => ({
      id: `${item.id}#${index}`,
      groupId: item.id,
      title: index === 0 ? title : `${slot.label} (continúa)`,
      start: segment.start,
      end: segment.end,
      classNames: [...classNames, 'fc-agenda--segment'],
      editable,
      // Redimensionar una visita partida se hace desde su formulario.
      durationEditable: false,
      backgroundColor: slot.mechanic?.color ?? undefined,
      extendedProps: { item, segmentIndex: index },
    }))
  }
  const event = item.event
  if (!event.blocksCapacity) classNames.push('fc-agenda--soft')
  return [
    {
      id: item.id,
      title: item.title,
      start: item.startAt,
      end: item.endAt,
      allDay: item.allDay,
      classNames,
      editable: canEdit && event.source === 'INTERNAL',
      display: kind === 'closure' ? 'block' : undefined,
      extendedProps: { item },
    },
  ]
}

/** Horario de negocio de FullCalendar a partir del horario semanal (claves ISO 1..7). */
export function toBusinessHours(schedule: Record<string, Array<{ start: string; end: string }>> | undefined) {
  if (!schedule) return undefined
  const out: Array<{ daysOfWeek: number[]; startTime: string; endTime: string }> = []
  for (const [key, spans] of Object.entries(schedule)) {
    const fcDay = Number(key) % 7 // 7 (domingo) → 0
    for (const span of spans) out.push({ daysOfWeek: [fcDay], startTime: span.start, endTime: span.end })
  }
  return out
}

export function scheduleBounds(schedule: Record<string, Array<{ start: string; end: string }>> | undefined) {
  const spans = Object.values(schedule ?? {}).flat()
  if (spans.length === 0) return { min: '07:00', max: '20:00' }
  const min = spans.reduce((acc, span) => (span.start < acc ? span.start : acc), '23:59')
  const max = spans.reduce((acc, span) => (span.end > acc ? span.end : acc), '00:00')
  return { min, max }
}
