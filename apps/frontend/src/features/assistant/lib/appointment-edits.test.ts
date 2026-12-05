import { describe, expect, it } from 'vitest'
import {
  readSlot,
  readSlotDayOnly,
  readVisit,
  readAppointment,
  scheduledDatePatch,
  slotSourceText,
  statusSentence,
  validateOtherDay,
} from './appointment-edits'
import type { DraftAction } from '@/features/assistant/model/types'

const act = (resolved: Record<string, unknown>) => ({ resolved }) as Pick<DraftAction, 'resolved'>

const daySlot = {
  id: '2026-12-11|m1|',
  startAt: null,
  endAt: null,
  scheduledDate: '2026-12-11',
  mechanicId: 'm1',
  bayId: null,
  label: 'viernes 11 de diciembre · sin hora · Juan',
}

describe('readSlot', () => {
  it('lee un hueco sin hora', () => {
    expect(readSlot(act({ slot: daySlot }))).toEqual({
      id: '2026-12-11|m1|',
      startAt: null,
      endAt: null,
      scheduledDate: '2026-12-11',
      mechanicId: 'm1',
      bayId: null,
      label: 'viernes 11 de diciembre · sin hora · Juan',
    })
    expect(readSlotDayOnly(act({ slot: daySlot }))).toBe('2026-12-11')
  })

  it('lee un hueco con hora sin scheduledDate', () => {
    const slot = readSlot(act({ slot: { id: 'x', startAt: '2026-12-11T09:00:00.000Z', endAt: '2026-12-11T10:00:00.000Z', label: 'l' } }))
    expect(slot?.scheduledDate).toBeNull()
    expect(slot?.startAt).toBe('2026-12-11T09:00:00.000Z')
  })

  it('sin hora ni día no hay hueco', () => {
    expect(readSlot(act({ slot: { id: 'x', startAt: null } }))).toBeNull()
  })
})

describe('readVisit y readAppointment', () => {
  it('visita y cita sin hora llevan scheduledDate', () => {
    expect(readVisit(act({ visit: { startAt: null, scheduledDate: '2026-12-11' } }))?.scheduledDate).toBe('2026-12-11')
    const ref = readAppointment(act({ appointment: { id: 'a1', startAt: null, scheduledDate: '2026-12-11', label: 'L' } }))
    expect(ref?.startAt).toBeNull()
    expect(ref?.scheduledDate).toBe('2026-12-11')
  })

  it('la frase de estado de una cita sin hora no dice 00:00', () => {
    const sentence = statusSentence(
      act({ newStatus: 'CANCELLED', appointment: { id: 'a1', startAt: null, scheduledDate: '2026-12-11', plate: '1234 BCD' } }),
      'Europe/Madrid',
    )
    expect(sentence).toContain('sin hora')
    expect(sentence).not.toContain('00:00')
  })
})

describe('scheduledDatePatch', () => {
  it('es null si ya es ese día sin hora', () => {
    expect(scheduledDatePatch(act({ slot: daySlot }), '2026-12-11')).toBeNull()
  })
  it('envía solo scheduledDate si cambia', () => {
    expect(scheduledDatePatch(act({ slot: daySlot }), '2026-12-12')).toEqual({ scheduledDate: '2026-12-12' })
    expect(scheduledDatePatch(act({}), '2026-12-11')).toEqual({ scheduledDate: '2026-12-11' })
  })
})

describe('validateOtherDay', () => {
  const now = Date.parse('2026-12-05T10:00:00.000Z')
  it('acepta hoy y días futuros', () => {
    expect(validateOtherDay('2026-12-05', 'Europe/Madrid', now)).toEqual({ ok: true, value: '2026-12-05' })
    expect(validateOtherDay('2026-12-11', 'Europe/Madrid', now).ok).toBe(true)
  })
  it('rechaza vacío, formato malo y pasado', () => {
    expect(validateOtherDay('', 'Europe/Madrid', now).ok).toBe(false)
    expect(validateOtherDay('11/12/2026', 'Europe/Madrid', now).ok).toBe(false)
    expect(validateOtherDay('2026-12-04', 'Europe/Madrid', now).ok).toBe(false)
  })
  it('usa el día de la zona del taller', () => {
    // 23:30 UTC del 5 ya es el 6 en Madrid: el 5 ha pasado.
    expect(validateOtherDay('2026-12-05', 'Europe/Madrid', Date.parse('2026-12-05T23:30:00.000Z')).ok).toBe(false)
  })
})

describe('slotSourceText', () => {
  it('habla del día en un hueco sin hora', () => {
    expect(slotSourceText('EXACT', true)).toBe('El día que dijiste')
    expect(slotSourceText('EXACT')).toBe('La hora que dijiste')
    expect(slotSourceText(null, true)).toBeNull()
  })
})
