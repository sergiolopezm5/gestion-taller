import { describe, expect, it } from 'vitest'
import { formatDayOnly, formatShortDeadline, formatSlotWhen, isDayOnly, parseLocalDate } from './date-time'

const NOW = new Date(2026, 10, 10, 9, 0) // 10 nov 2026, hora local

describe('parseLocalDate', () => {
  it('devuelve la medianoche local del mismo día (no UTC)', () => {
    const d = parseLocalDate('2026-11-13')
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 10, 13, 0])
  })

  it('el día no cambia en el cambio de hora de marzo y octubre', () => {
    expect(parseLocalDate('2026-03-29').getDate()).toBe(29)
    expect(parseLocalDate('2026-10-25').getDate()).toBe(25)
  })

  it('ignora la parte horaria si llega un ISO', () => {
    expect(parseLocalDate('2026-11-13T23:30:00.000Z').getDate()).toBe(13)
  })
})

describe('isDayOnly', () => {
  it('solo es cierto con timing DAY_ONLY', () => {
    expect(isDayOnly({ timing: 'DAY_ONLY' })).toBe(true)
    expect(isDayOnly({ timing: 'TIMED' })).toBe(false)
    expect(isDayOnly({ timing: 'UNSCHEDULED' })).toBe(false)
    expect(isDayOnly({})).toBe(false)
    expect(isDayOnly(null)).toBe(false)
    expect(isDayOnly(undefined)).toBe(false)
  })
})

describe('formatDayOnly', () => {
  it('etiqueta relativa y «sin hora», sin reloj', () => {
    expect(formatDayOnly('2026-11-10', NOW)).toBe('Hoy · sin hora')
    expect(formatDayOnly('2026-11-11', NOW)).toBe('Mañana · sin hora')
    expect(formatDayOnly('2026-11-09', NOW)).toBe('Ayer · sin hora')
  })

  it('un día lejano muestra el día correcto y no contiene 00:00', () => {
    const out = formatDayOnly('2026-11-13', NOW)
    expect(out).toContain('13')
    expect(out).toContain('sin hora')
    expect(out).not.toContain('00:00')
  })
})

describe('formatSlotWhen', () => {
  it('DAY_ONLY: «sin hora» y nunca 00:00, aunque venga startAt', () => {
    const out = formatSlotWhen({ timing: 'DAY_ONLY', scheduledDate: '2026-11-13', startAt: '2026-11-12T23:00:00.000Z', endAt: null })
    expect(out).toContain('sin hora')
    expect(out).not.toContain('00:00')
    expect(out).toContain('13')
  })

  it('TIMED: rango de horas', () => {
    const out = formatSlotWhen({ timing: 'TIMED', startAt: '2026-11-13T09:00:00.000Z', endAt: '2026-11-13T11:00:00.000Z' })
    expect(out).toContain('10:00–12:00') // Europe/Madrid, UTC+1
  })

  it('sin hora de fin muestra solo la de inicio', () => {
    expect(formatSlotWhen({ timing: 'TIMED', startAt: '2026-11-13T09:00:00.000Z' })).toMatch(/· 10:00$/)
  })

  it('sin fecha', () => {
    expect(formatSlotWhen({ timing: 'UNSCHEDULED', startAt: null })).toBe('Sin fecha')
  })

  it('DAY_ONLY sin scheduledDate ni startAt cae en «Sin fecha»', () => {
    expect(formatSlotWhen({ timing: 'DAY_ONLY', startAt: null, scheduledDate: null })).toBe('Sin fecha')
  })
})
describe('formatShortDeadline', () => {
  const now = new Date(2026, 11, 10, 9, 0)

  it('hoy: solo la hora', () => {
    expect(formatShortDeadline(new Date(2026, 11, 10, 18, 5), now)).toBe('18:05')
  })

  it('otro día: día y mes corto, sin punto', () => {
    expect(formatShortDeadline(new Date(2026, 11, 12, 13, 0), now)).toBe('12 dic')
    expect(formatShortDeadline(new Date(2026, 11, 9, 13, 0), now)).toBe('9 dic')
  })

  it('fecha inválida: guion', () => {
    expect(formatShortDeadline('no-es-fecha', now)).toBe('—')
  })
})
