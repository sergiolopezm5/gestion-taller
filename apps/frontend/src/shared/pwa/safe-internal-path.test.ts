import { describe, expect, it } from 'vitest'
import { safeInternalPath } from './safe-internal-path'

const UUID = '3f1c2b9e-8a4d-4e5f-9b6a-1c2d3e4f5a6b'

describe('safeInternalPath (spec §7.1, SEC-39)', () => {
  it.each([
    '/\\evil.com',
    '/%5Cevil.com',
    '/\\t/evil.com',
    '/\t/evil.com',
    '//evil.com',
    'https://evil.com',
    'https://evil.com/work-orders/x',
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,hola',
    '/login',
    '/login?next=/dashboard',
    '/settings/users',
    '/tv/abc',
    '/api/push/config',
    `/work-orders/${UUID}\u0000`,
    '/dashboard\u007f',
    '/work-orders/',
    '/work-orders/../settings/users',
    '/dashboardx',
    '/asistentes',
    'work-orders/abc',
    '',
    ' /dashboard',
    `/dashboard?${'a'.repeat(3000)}`,
  ])('rechaza %j', (value) => {
    expect(safeInternalPath(value)).toBe('/')
  })

  it.each([null, undefined, 42, {}, ['/dashboard']])('rechaza lo que no es texto (%j)', (value) => {
    expect(safeInternalPath(value)).toBe('/')
  })

  it.each([
    `/work-orders/${UUID}`,
    '/asistente',
    '/asistente/por-aprobar',
    '/schedule',
    '/schedule?date=2026-12-05',
    '/workflow?view=today',
    '/dashboard',
    '/cuenta/app',
  ])('deja pasar %j intacta', (value) => {
    expect(safeInternalPath(value)).toBe(value)
  })

  it('quita el fragmento', () => {
    expect(safeInternalPath('/dashboard#x')).toBe('/dashboard')
  })
})
