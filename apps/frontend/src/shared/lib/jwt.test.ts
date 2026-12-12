import { describe, expect, it } from 'vitest'
import { fakeJwt } from '@/test/jwt-fixture'
import { decodeJwtPayload, isTokenExpired } from './jwt'

const NOW = Date.UTC(2026, 11, 12, 10, 0, 0)

describe('decodeJwtPayload', () => {
  it('lee el payload en base64url', () => {
    expect(decodeJwtPayload(fakeJwt({ email: 'ana@taller.es', sub: 'u1' }))).toEqual({
      email: 'ana@taller.es',
      sub: 'u1',
    })
  })

  it('null si no hay token o no es un JWT', () => {
    expect(decodeJwtPayload(null)).toBeNull()
    expect(decodeJwtPayload('basura')).toBeNull()
    expect(decodeJwtPayload('a.%%%.c')).toBeNull()
    expect(decodeJwtPayload(`a.${btoa('"texto"')}.c`)).toBeNull()
  })
})

describe('isTokenExpired', () => {
  it('caducado si el exp ya pasó (o es justo ahora)', () => {
    expect(isTokenExpired(fakeJwt({ exp: NOW / 1000 - 1 }), NOW)).toBe(true)
    expect(isTokenExpired(fakeJwt({ exp: NOW / 1000 }), NOW)).toBe(true)
  })

  it('vigente si el exp es futuro', () => {
    expect(isTokenExpired(fakeJwt({ exp: NOW / 1000 + 60 }), NOW)).toBe(false)
  })

  it('sin exp o ilegible no cuenta como caducado (decide el servidor)', () => {
    expect(isTokenExpired(fakeJwt({ sub: 'u1' }), NOW)).toBe(false)
    expect(isTokenExpired(fakeJwt({ exp: 'mañana' }), NOW)).toBe(false)
    expect(isTokenExpired('basura', NOW)).toBe(false)
    expect(isTokenExpired(null, NOW)).toBe(false)
  })
})
