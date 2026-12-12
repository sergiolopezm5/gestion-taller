import { describe, expect, it } from 'vitest'
import type { WorkSlot } from '@/features/planning/model/types'
import {
  clearVisitTime,
  formatVisitWhen,
  isVisitDated,
  isVisitDayOnly,
  isVisitPlaced,
  newVisit,
  sortVisits,
  splitVisit,
  validateVisits,
  VISIT_LABEL_MAX,
  visitFromSlot,
  visitToSyncItem,
} from './visits'

const slot = (over: Partial<WorkSlot>) =>
  ({
    id: 's1',
    label: 'Revisión',
    startAt: null,
    endAt: null,
    scheduledDate: null,
    timing: 'UNSCHEDULED',
    durationMinutes: 60,
    status: 'PLANNED',
    requiresBay: true,
    notes: null,
    mechanic: { id: 'm1', name: 'Ana', color: null },
    bay: { id: 'b1', name: 'Elevador 1', type: 'LIFT' },
    ...over,
  }) as WorkSlot

describe('validateVisits (hora vacía = solo día, D-362)', () => {
  it('fecha sin hora es válida: visita de solo día, sin interruptor', () => {
    expect(validateVisits([newVisit({ key: 'a', date: '2026-11-13' })])).toEqual({})
  })

  it('hora sin fecha es un error', () => {
    expect(validateVisits([newVisit({ key: 'a', time: '10:00' })]).a).toBe('Falta la fecha.')
  })

  it('duración mínima de 5 min', () => {
    expect(validateVisits([newVisit({ key: 'a', durationMinutes: 4 })]).a).toMatch(/mínima/)
  })

  it('requireDated admite una visita solo con día', () => {
    expect(validateVisits([newVisit({ key: 'a', date: '2026-11-13' })], { requireDated: true })).toEqual({})
  })

  it('requireDated exige al menos la fecha; con visita completa con hora también pasa', () => {
    expect(validateVisits([newVisit({ key: 'a' })], { requireDated: true }).a).toMatch(/día/)
    expect(validateVisits([newVisit({ key: 'a', date: '2026-11-13', time: '10:00' })], { requireDated: true })).toEqual({})
  })

  it('requireDated admite una visita ya empezada aunque no tenga día', () => {
    expect(validateVisits([newVisit({ key: 'a', status: 'IN_PROGRESS' })], { requireDated: true })).toEqual({})
  })
})

describe('isVisitDated / isVisitDayOnly / isVisitPlaced', () => {
  it('con fecha y hora: con hora', () => {
    const v = { date: '2026-11-13', time: '10:00' }
    expect(isVisitDated(v)).toBe(true)
    expect(isVisitDayOnly(v)).toBe(false)
    expect(isVisitPlaced(v)).toBe(true)
  })

  it('con fecha y sin hora: solo día', () => {
    const v = { date: '2026-11-13', time: '' }
    expect(isVisitDated(v)).toBe(false)
    expect(isVisitDayOnly(v)).toBe(true)
    expect(isVisitPlaced(v)).toBe(true)
  })

  it('sin nada no está colocada', () => {
    const v = { date: '', time: '' }
    expect(isVisitPlaced(v)).toBe(false)
    expect(isVisitDayOnly(v)).toBe(false)
  })
})

describe('clearVisitTime', () => {
  it('borrar la hora quita la hora y el elevador asignado', () => {
    const visit = newVisit({ date: '2026-11-13', time: '10:00', bayId: 'b1', requiresBay: true })
    const cleared = { ...visit, ...clearVisitTime() }
    expect(cleared).toMatchObject({ date: '2026-11-13', time: '', bayId: null })
    expect(isVisitDayOnly(cleared)).toBe(true)
    const out = visitToSyncItem(cleared)
    expect(out.scheduledDate).toBe('2026-11-13')
    expect('bayId' in out).toBe(false)
  })
})

describe('visitToSyncItem', () => {
  const base = { key: 'a', id: 'x', label: ' Frenos ', requiresBay: true, mechanicId: 'm1', bayId: 'b1', durationMinutes: 90 }

  it('fecha sin hora: scheduledDate, sin startAt, sin bayId, sin autoPlace', () => {
    const out = visitToSyncItem(newVisit({ ...base, date: '2026-11-13' }))
    expect(out.scheduledDate).toBe('2026-11-13')
    expect('startAt' in out).toBe(false)
    expect('bayId' in out).toBe(false)
    expect('autoPlace' in out).toBe(false)
    expect(out).toMatchObject({ id: 'x', label: 'Frenos', durationMinutes: 90, mechanicId: 'm1' })
  })

  it('con hora: startAt ISO, bayId y sin scheduledDate', () => {
    const out = visitToSyncItem(newVisit({ ...base, date: '2026-11-13', time: '10:00' }))
    expect(out.startAt).toBe('2026-11-13T09:00:00.000Z') // Europe/Madrid, UTC+1
    expect(out.bayId).toBe('b1')
    expect('scheduledDate' in out).toBe(false)
  })

  it('sin fecha: startAt null y sin scheduledDate', () => {
    const out = visitToSyncItem(newVisit({ ...base }))
    expect(out.startAt).toBeNull()
    expect('scheduledDate' in out).toBe(false)
  })

  it('etiqueta vacía usa el fallback y la duración se redondea con mínimo de 5', () => {
    const out = visitToSyncItem(newVisit({ label: '  ', durationMinutes: 2.4 }), 'Cita')
    expect(out.label).toBe('Cita')
    expect(out.durationMinutes).toBe(5)
  })
})

describe('visitFromSlot', () => {
  it('slot DAY_ONLY con scheduledDate: date y time vacío', () => {
    const v = visitFromSlot(slot({ timing: 'DAY_ONLY', scheduledDate: '2026-11-13' }))
    expect(v).toMatchObject({ date: '2026-11-13', time: '', id: 's1', bayId: 'b1', mechanicId: 'm1' })
    expect(isVisitDayOnly(v)).toBe(true)
  })

  it('slot con hora: fecha y hora locales', () => {
    const v = visitFromSlot(slot({ timing: 'TIMED', startAt: '2026-11-13T09:00:00.000Z', endAt: '2026-11-13T10:00:00.000Z' }))
    expect(v).toMatchObject({ date: '2026-11-13', time: '10:00' })
    expect(isVisitDated(v)).toBe(true)
  })

  it('slot sin fecha: date y time vacíos', () => {
    expect(visitFromSlot(slot({}))).toMatchObject({ date: '', time: '' })
  })

  it('ida y vuelta de una visita de día', () => {
    const out = visitToSyncItem(visitFromSlot(slot({ timing: 'DAY_ONLY', scheduledDate: '2026-11-13' })))
    expect(out.scheduledDate).toBe('2026-11-13')
    expect('startAt' in out).toBe(false)
  })
})

describe('splitVisit', () => {
  it('con un nombre de 200 caracteres, cada parte (con «(1/2)») sigue dentro del límite', () => {
    const parts = splitVisit(newVisit({ label: 'a'.repeat(VISIT_LABEL_MAX), durationMinutes: 600, date: '2026-11-13' }), 480)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(part.label.length).toBeLessThanOrEqual(VISIT_LABEL_MAX)
    expect(parts[0].label).toMatch(/… \(1\/\d\)$/)
  })

  it('con un nombre corto lo deja tal cual con el sufijo', () => {
    const parts = splitVisit(newVisit({ label: 'Motor', durationMinutes: 600 }), 480)
    expect(parts[0].label).toBe(`Motor (1/${parts.length})`)
  })
})

describe('sortVisits', () => {
  it('primero las de día, luego por hora, al final las sin fecha; no muta la entrada', () => {
    const timed = slot({ id: 't', timing: 'TIMED', startAt: '2026-11-13T09:00:00.000Z' }) // 10:00 local
    const dayOnly = slot({ id: 'd', timing: 'DAY_ONLY', scheduledDate: '2026-11-13' }) // 00:00 local
    const none = slot({ id: 'n' })
    const earlier = slot({ id: 'e', timing: 'TIMED', startAt: '2026-11-12T09:00:00.000Z' })
    const input = [none, timed, dayOnly, earlier]
    expect(sortVisits(input).map((s) => s.id)).toEqual(['e', 'd', 't', 'n'])
    expect(input.map((s) => s.id)).toEqual(['n', 't', 'd', 'e'])
  })
})

describe('formatVisitWhen', () => {
  it('visita de día: «sin hora», nunca 00:00', () => {
    const out = formatVisitWhen(slot({ timing: 'DAY_ONLY', scheduledDate: '2026-11-13' }))
    expect(out).toContain('sin hora')
    expect(out).not.toContain('00:00')
  })

  it('con hora y sin fecha', () => {
    expect(formatVisitWhen(slot({ timing: 'TIMED', startAt: '2026-11-13T09:00:00.000Z', endAt: '2026-11-13T10:00:00.000Z' }))).toContain('10:00–11:00')
    expect(formatVisitWhen(slot({}))).toBe('Sin fecha')
  })
})
