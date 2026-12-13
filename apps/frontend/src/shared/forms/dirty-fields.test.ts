import { describe, expect, it } from 'vitest'
import { hasDirtyFields } from '@/shared/forms/dirty-fields'

describe('hasDirtyFields', () => {
  it('vacíos y sin cambios: false', () => {
    expect(hasDirtyFields(undefined)).toBe(false)
    expect(hasDirtyFields(null)).toBe(false)
    expect(hasDirtyFields({})).toBe(false)
    expect(hasDirtyFields([])).toBe(false)
    expect(hasDirtyFields([{ name: false }, { name: false, qty: false }])).toBe(false)
  })

  it('un true a cualquier profundidad: true', () => {
    expect(hasDirtyFields(true)).toBe(true)
    expect(hasDirtyFields([{ name: false }, { qty: true }])).toBe(true)
    expect(hasDirtyFields({ lines: [{ a: { b: [false, true] } }] })).toBe(true)
  })

  it('huecos de array (undefined) no cuentan', () => {
    expect(hasDirtyFields([undefined, { a: false }])).toBe(false)
    expect(hasDirtyFields([undefined, { a: true }])).toBe(true)
  })
})
