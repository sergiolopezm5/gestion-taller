import { describe, expect, it } from 'vitest'
import {
  formatMissing,
  formatTaxPercent,
  getLaborMissing,
  getPartMissing,
} from './line-completeness'

describe('formatMissing', () => {
  it('compone el texto con comas y «y»', () => {
    expect(formatMissing([])).toBe('')
    expect(formatMissing(['tiempo'])).toBe('Falta tiempo')
    expect(formatMissing(['tiempo', 'precio'])).toBe('Falta tiempo y precio')
    expect(formatMissing(['tiempo', 'precio', 'impuesto'])).toBe('Falta tiempo, precio y impuesto')
  })
})

describe('getLaborMissing', () => {
  const ok = { billedMinutes: 60, rateSnapshot: '40' }

  it('una M.O. completa no tiene avisos', () => {
    expect(getLaborMissing(ok, 21)).toEqual([])
  })

  it('sin tiempo: nulo, cero o vacío', () => {
    expect(getLaborMissing({ ...ok, billedMinutes: null }, 21)).toEqual(['tiempo'])
    expect(getLaborMissing({ ...ok, billedMinutes: 0 }, 21)).toEqual(['tiempo'])
    expect(getLaborMissing({ ...ok, billedMinutes: '' }, 21)).toEqual(['tiempo'])
  })

  it('sin tarifa solo cuando es nula o vacía: 0 es un precio explícito', () => {
    expect(getLaborMissing({ ...ok, rateSnapshot: null }, 21)).toEqual(['precio'])
    expect(getLaborMissing({ ...ok, rateSnapshot: '' }, 21)).toEqual(['precio'])
    expect(getLaborMissing({ ...ok, rateSnapshot: '0' }, 21)).toEqual([])
    expect(getLaborMissing({ ...ok, rateSnapshot: 0 }, 21)).toEqual([])
  })

  it('impuesto nulo, y 0 % es válido', () => {
    expect(getLaborMissing(ok, null)).toEqual(['impuesto'])
    expect(getLaborMissing(ok, undefined)).toEqual(['impuesto'])
    expect(getLaborMissing(ok, 0)).toEqual([])
    expect(getLaborMissing(ok, '0')).toEqual([])
  })

  it('acumula en orden tiempo, precio, impuesto', () => {
    const missing = getLaborMissing({ billedMinutes: null, rateSnapshot: null }, null)
    expect(missing).toEqual(['tiempo', 'precio', 'impuesto'])
    expect(formatMissing(missing)).toBe('Falta tiempo, precio y impuesto')
  })
})

describe('getPartMissing', () => {
  const ok = { quantity: '2', unitPrice: '10' }

  it('un material completo no tiene avisos', () => {
    expect(getPartMissing(ok, 21)).toEqual([])
  })

  it('sin cantidad: nula, cero o vacía', () => {
    expect(getPartMissing({ ...ok, quantity: null }, 21)).toEqual(['cantidad'])
    expect(getPartMissing({ ...ok, quantity: '0' }, 21)).toEqual(['cantidad'])
    expect(getPartMissing({ ...ok, quantity: '' }, 21)).toEqual(['cantidad'])
  })

  it('sin precio solo si es nulo o vacío; 0 cuenta como precio', () => {
    expect(getPartMissing({ ...ok, unitPrice: null }, 21)).toEqual(['precio'])
    expect(getPartMissing({ ...ok, unitPrice: undefined }, 21)).toEqual(['precio'])
    expect(getPartMissing({ ...ok, unitPrice: '0' }, 21)).toEqual([])
  })

  it('impuesto nulo y combinaciones', () => {
    expect(getPartMissing(ok, null)).toEqual(['impuesto'])
    const missing = getPartMissing({ quantity: 0, unitPrice: null }, null)
    expect(formatMissing(missing)).toBe('Falta cantidad, precio y impuesto')
  })

  it('cantidad decimal es válida', () => {
    expect(getPartMissing({ ...ok, quantity: '0.5' }, 21)).toEqual([])
  })
})

describe('formatTaxPercent', () => {
  it('muestra el porcentaje o «—» si no hay impuesto', () => {
    expect(formatTaxPercent(null)).toBe('—')
    expect(formatTaxPercent(undefined)).toBe('—')
    expect(formatTaxPercent(21)).toMatch(/^21\s?%$/)
    expect(formatTaxPercent(0)).toMatch(/^0\s?%$/)
  })
})
