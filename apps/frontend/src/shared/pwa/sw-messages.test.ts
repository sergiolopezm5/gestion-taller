import { describe, expect, it } from 'vitest'
import { isOwnServiceWorkerMessage, navigateTarget } from './sw-messages'

const origin = 'https://taller.example'

describe('isOwnServiceWorkerMessage (SEC-40)', () => {
  it('acepta el SW del propio origen', () => {
    expect(isOwnServiceWorkerMessage({ origin, sourceScriptUrl: `${origin}/sw.js` }, origin)).toBe(true)
  })

  it('rechaza sin SW de origen (p. ej. otra ventana o un iframe)', () => {
    expect(isOwnServiceWorkerMessage({ origin, sourceScriptUrl: null }, origin)).toBe(false)
  })

  it('rechaza otro origen', () => {
    expect(
      isOwnServiceWorkerMessage({ origin: 'https://evil.com', sourceScriptUrl: `${origin}/sw.js` }, origin),
    ).toBe(false)
    expect(
      isOwnServiceWorkerMessage({ origin, sourceScriptUrl: 'https://evil.com/sw.js' }, origin),
    ).toBe(false)
    expect(isOwnServiceWorkerMessage({ origin, sourceScriptUrl: 'no-url' }, origin)).toBe(false)
  })
})

describe('navigateTarget', () => {
  it('valida la url otra vez', () => {
    expect(navigateTarget({ type: 'NAVIGATE', url: '/asistente/por-aprobar' })).toBe('/asistente/por-aprobar')
    expect(navigateTarget({ type: 'NAVIGATE', url: 'https://evil.com' })).toBe('/')
    expect(navigateTarget({ type: 'NAVIGATE', url: '/login' })).toBe('/')
  })

  it('ignora otros mensajes', () => {
    expect(navigateTarget({ type: 'SKIP_WAITING' })).toBeNull()
    expect(navigateTarget(null)).toBeNull()
    expect(navigateTarget('NAVIGATE')).toBeNull()
  })
})
