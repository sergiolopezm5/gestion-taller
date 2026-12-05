import { describe, expect, it } from 'vitest'
import { countAlerts, formatMinutesShort, formatStatusAlert, liveStatusAlert } from '@/shared/lib/status-alert'

const now = new Date('2026-12-05T12:00:00Z')
const ago = (min: number) => new Date(now.getTime() - min * 60000).toISOString()
const card = (min: number, limit: number | null | undefined) => ({
  statusChangedAt: ago(min),
  statusAlert:
    limit === undefined
      ? undefined
      : { overdue: false, minutesInStatus: 0, limitMinutes: limit, overdueMinutes: 0 },
})

describe('formatMinutesShort', () => {
  it('formatea minutos, horas y días', () => {
    expect(formatMinutesShort(45)).toBe('45 min')
    expect(formatMinutesShort(180)).toBe('3 h')
    expect(formatMinutesShort(200)).toBe('3 h 20 min')
    expect(formatMinutesShort(1440 + 240)).toBe('1 d 4 h')
    expect(formatMinutesShort(2 * 1440)).toBe('2 d')
  })
})

describe('formatStatusAlert', () => {
  it('incluye el límite', () => {
    expect(formatStatusAlert({ minutesInStatus: 200, limitMinutes: 180 })).toBe('3 h 20 min · límite 3 h')
  })
})

describe('liveStatusAlert', () => {
  it('salta solo al superar el límite', () => {
    expect(liveStatusAlert(card(60, 60), now)?.overdue).toBe(false)
    const a = liveStatusAlert(card(80, 60), now)
    expect(a).toMatchObject({ overdue: true, minutesInStatus: 80, overdueMinutes: 20, limitMinutes: 60 })
  })
  it('alerta en cuanto supera el límite, aunque no haya pasado un minuto entero (como el backend)', () => {
    const justOver = {
      statusChangedAt: new Date(now.getTime() - 60 * 60000 - 30_000).toISOString(),
      statusAlert: { overdue: true, minutesInStatus: 60, limitMinutes: 60, overdueMinutes: 0 },
    }
    expect(liveStatusAlert(justOver, now)).toMatchObject({ overdue: true, minutesInStatus: 60, overdueMinutes: 0 })
  })
  it('sin límite o sin statusAlert no hay alerta', () => {
    expect(liveStatusAlert(card(999, null), now)).toBeNull()
    expect(liveStatusAlert(card(999, undefined), now)).toBeNull()
  })
})

describe('countAlerts', () => {
  it('cuenta las tarjetas pasadas de límite', () => {
    expect(countAlerts([card(80, 60), card(10, 60), card(500, null), card(90, 30)], now)).toBe(2)
  })
})
