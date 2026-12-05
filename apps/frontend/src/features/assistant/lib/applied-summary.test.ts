import { describe, expect, it } from 'vitest'
import { appliedToast } from './applied-summary'
import type { AssistantDraft, DraftAction } from '@/features/assistant/model/types'

const draftOf = (action: Partial<DraftAction>) =>
  ({ status: 'APPLIED', actions: [{ status: 'APPLIED', doubts: [], ...action }] }) as unknown as AssistantDraft

const daySlot = { id: '2026-12-11|m1|', startAt: null, scheduledDate: '2026-12-11', label: 'x' }

describe('appliedToast', () => {
  it('crear sin hora', () => {
    const toast = appliedToast(draftOf({ type: 'CREATE_APPOINTMENT', resolved: { slot: daySlot } }), 'Europe/Madrid')
    expect(toast?.title).toBe('Cita creada para el viernes 11 (sin hora)')
  })
  it('crear sin hora con matrícula', () => {
    const toast = appliedToast(draftOf({ type: 'CREATE_APPOINTMENT', resolved: { slot: daySlot, vehicleLabel: '1234 BCD · Seat' } }), 'Europe/Madrid')
    expect(toast?.title).toBe('Cita creada para el viernes 11 (sin hora) · 1234 BCD')
  })
  it('mover a sin hora', () => {
    const toast = appliedToast(draftOf({ type: 'RESCHEDULE_APPOINTMENT', resolved: { slot: daySlot } }), 'Europe/Madrid')
    expect(toast?.title).toBe('Cita movida al viernes 11 (sin hora)')
  })
  it('mover a un hueco con hora no dice sin hora', () => {
    const slot = { id: 'x', startAt: '2026-12-11T09:00:00.000Z', endAt: '2026-12-11T10:00:00.000Z', label: 'x' }
    const toast = appliedToast(draftOf({ type: 'RESCHEDULE_APPOINTMENT', resolved: { slot } }), 'Europe/Madrid')
    expect(toast?.title).toContain('10:00')
    expect(toast?.title).not.toContain('sin hora')
  })
})
