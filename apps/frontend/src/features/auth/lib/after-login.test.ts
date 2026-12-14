import { describe, expect, it } from 'vitest'
import {
  AFTER_LOGIN_KEY,
  afterLoginTarget,
  clearAfterLogin,
  forgetAfterLoginOnLogout,
  rememberAfterLogin,
} from './after-login'

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  }
}

describe('vuelta tras el login (spec §7.4)', () => {
  it('guarda una ruta de la lista y vuelve a ella', () => {
    const storage = memoryStorage()
    rememberAfterLogin('/work-orders/abc?tab=1', storage)
    expect(storage.map.get(AFTER_LOGIN_KEY)).toBe('/work-orders/abc?tab=1')
    expect(afterLoginTarget(storage)).toBe('/work-orders/abc?tab=1')
  })

  it('tras la sesión caducada vuelve a «Nueva OT» con `?create=work-order` y el modal reabre con el borrador (T-0080)', () => {
    const storage = memoryStorage()
    rememberAfterLogin('/workflow?create=work-order', storage)
    expect(afterLoginTarget(storage)).toBe('/workflow?create=work-order')
  })

  it('no guarda rutas fuera de la lista y borra la anterior', () => {
    const storage = memoryStorage()
    rememberAfterLogin('/asistente', storage)
    rememberAfterLogin('/settings/users', storage)
    expect(storage.map.has(AFTER_LOGIN_KEY)).toBe(false)
    expect(afterLoginTarget(storage)).toBe('/dashboard')
  })

  it('un valor manipulado en sessionStorage no sale del origen ni vuelve a /login', () => {
    const storage = memoryStorage()
    for (const value of ['//evil.com', 'https://evil.com', '/login', 'javascript:alert(1)', '/\\evil.com']) {
      storage.map.set(AFTER_LOGIN_KEY, value)
      expect(afterLoginTarget(storage)).toBe('/dashboard')
    }
  })

  it('sin nada guardado o sin almacenamiento → /dashboard', () => {
    expect(afterLoginTarget(memoryStorage())).toBe('/dashboard')
    expect(afterLoginTarget(null)).toBe('/dashboard')
  })

  it('clearAfterLogin la borra', () => {
    const storage = memoryStorage()
    rememberAfterLogin('/schedule?date=2026-12-05', storage)
    clearAfterLogin(storage)
    expect(afterLoginTarget(storage)).toBe('/dashboard')
  })

  it('tras cerrar sesión no se guarda la pantalla desde la que se sale (ni con doble render)', () => {
    const storage = memoryStorage()
    rememberAfterLogin('/asistente', storage)
    forgetAfterLoginOnLogout(storage)
    rememberAfterLogin('/work-orders/abc', storage)
    rememberAfterLogin('/work-orders/abc', storage)
    expect(afterLoginTarget(storage)).toBe('/dashboard')
  })

  it('tras el siguiente login (clearAfterLogin) se vuelve a guardar', () => {
    const storage = memoryStorage()
    forgetAfterLoginOnLogout(storage)
    clearAfterLogin(storage)
    rememberAfterLogin('/work-orders/abc', storage)
    expect(afterLoginTarget(storage)).toBe('/work-orders/abc')
  })
})
