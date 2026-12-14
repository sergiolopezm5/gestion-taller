import { describe, expect, it } from 'vitest'
import { isSpanishPlate, normalizeFluidPlate, validFluidPlate } from '@/features/vehicleFluids/lib/plate'

describe('matrícula de fluidos', () => {
  it('normaliza: mayúsculas, sin espacios ni guiones, y tolera null/undefined', () => {
    expect(normalizeFluidPlate(' 1234-bcd ')).toBe('1234BCD')
    expect(normalizeFluidPlate('m 1234 ab')).toBe('M1234AB')
    expect(normalizeFluidPlate(null)).toBe('')
    expect(normalizeFluidPlate(undefined)).toBe('')
  })

  it('acepta la actual (sin vocales ni Ñ/Q) y la provincial', () => {
    expect(isSpanishPlate('1234BCD')).toBe(true)
    expect(isSpanishPlate('M1234AB')).toBe(true)
    expect(isSpanishPlate('GC1234')).toBe(true)
  })

  it('rechaza vocales, formatos ajenos y vacío', () => {
    expect(isSpanishPlate('1234AEI')).toBe(false)
    expect(isSpanishPlate('1234QBC')).toBe(false)
    expect(isSpanishPlate('AB12CD')).toBe(false)
    expect(isSpanishPlate('')).toBe(false)
    expect(isSpanishPlate('12345BCD')).toBe(false)
  })

  it('validFluidPlate devuelve la normalizada o null', () => {
    expect(validFluidPlate('5502 ncv')).toBe('5502NCV')
    expect(validFluidPlate('xx')).toBeNull()
    expect(validFluidPlate(undefined)).toBeNull()
  })
})
