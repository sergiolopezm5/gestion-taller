import { describe, expect, it } from 'vitest'
import type { WorkSlot } from '@/features/planning/model/types'
import { dayOnlyDate, isDayOnlyItem, slotToAgendaItem, toCalendarEvents } from './agenda-items'

function makeSlot(over: Partial<WorkSlot> = {}): WorkSlot {
  return {
    id: 's1',
    label: 'Cambio de aceite',
    startAt: '2026-11-13T09:00:00.000Z',
    endAt: '2026-11-13T10:00:00.000Z',
    scheduledDate: null,
    timing: 'TIMED',
    durationMinutes: 60,
    status: 'PLANNED',
    isPinned: false,
    waitingReason: null,
    requiresBay: false,
    notes: null,
    startedAt: null,
    completedAt: null,
    appointmentId: 'a1',
    workOrderId: null,
    mechanic: null,
    bay: null,
    vehicle: { plate: null, label: null },
    customer: { name: null, phone: null },
    appointment: null,
    workOrder: null,
    ...over,
  } as WorkSlot
}

const dayOnlySlot = () => makeSlot({ timing: 'DAY_ONLY', scheduledDate: '2026-11-13', startAt: null, endAt: null, durationMinutes: 90 })

describe('slotToAgendaItem', () => {
  it('DAY_ONLY: allDay y scheduledDate, sin horas inventadas', () => {
    const item = slotToAgendaItem(dayOnlySlot())
    expect(item.allDay).toBe(true)
    expect(item.kind === 'SLOT' && item.scheduledDate).toBe('2026-11-13')
    expect(item.startAt).toBe('')
    expect(item.endAt).toBe('')
  })

  it('TIMED: no es allDay y no lleva scheduledDate', () => {
    const item = slotToAgendaItem(makeSlot())
    expect(item.allDay).toBe(false)
    expect('scheduledDate' in item).toBe(false)
    expect(item.startAt).toBe('2026-11-13T09:00:00.000Z')
  })

  it('un slot TIMED con scheduledDate residual no es de solo día', () => {
    expect(slotToAgendaItem(makeSlot({ scheduledDate: '2026-11-13' })).allDay).toBe(false)
  })
})

describe('isDayOnlyItem / dayOnlyDate', () => {
  it('detectan el ítem de solo día por timing', () => {
    const dayOnly = slotToAgendaItem(dayOnlySlot())
    const timed = slotToAgendaItem(makeSlot())
    expect(isDayOnlyItem(dayOnly)).toBe(true)
    expect(isDayOnlyItem(timed)).toBe(false)
    expect(dayOnlyDate(dayOnly)).toBe('2026-11-13')
  })

  it('dayOnlyDate cae a slot.scheduledDate y devuelve vacío para eventos', () => {
    const item = slotToAgendaItem(dayOnlySlot())
    if (item.kind !== 'SLOT') throw new Error('esperaba SLOT')
    expect(dayOnlyDate({ ...item, scheduledDate: undefined })).toBe('2026-11-13')
    const event = { kind: 'AGENDA_EVENT', id: 'e', agendaEventId: 'e', title: 'x', startAt: '', endAt: '', allDay: true } as never
    expect(dayOnlyDate(event)).toBe('')
    expect(isDayOnlyItem(event)).toBe(false)
  })
})

describe('toCalendarEvents', () => {
  it('DAY_ONLY: un evento allDay en scheduledDate, con clase fc-agenda--day-only y duración en el título', () => {
    const [event, ...rest] = toCalendarEvents(slotToAgendaItem(dayOnlySlot()), true)
    expect(rest).toHaveLength(0)
    expect(event.allDay).toBe(true)
    expect(event.start).toBe('2026-11-13')
    expect(event.end).toBeUndefined()
    expect(event.classNames).toContain('fc-agenda--day-only')
    expect(event.title).toBe('Cambio de aceite · 1 h 30')
    expect(event.durationEditable).toBe(false)
    expect(event.editable).toBe(true)
  })

  it('DAY_ONLY no es editable sin permiso o si la visita no está PLANNED', () => {
    expect(toCalendarEvents(slotToAgendaItem(dayOnlySlot()), false)[0].editable).toBe(false)
    const done = makeSlot({ ...dayOnlySlot(), status: 'DONE' })
    expect(toCalendarEvents(slotToAgendaItem(done), true)[0].editable).toBe(false)
  })

  it('TIMED: evento con hora, sin clase day-only', () => {
    const [event] = toCalendarEvents(slotToAgendaItem(makeSlot()), true)
    expect(event.allDay).toBeUndefined()
    expect(event.start).toBe('2026-11-13T09:00:00.000Z')
    expect(event.end).toBe('2026-11-13T10:00:00.000Z')
    expect(event.classNames).not.toContain('fc-agenda--day-only')
    expect(event.durationEditable).toBe(true)
  })

  it('añade «+N sin fecha» al título de una visita de día', () => {
    const slot = dayOnlySlot()
    const [event] = toCalendarEvents(slotToAgendaItem(slot), true, new Map([['a1', 2]]))
    expect(event.title).toBe('Cambio de aceite · +2 sin fecha · 1 h 30')
  })
})
