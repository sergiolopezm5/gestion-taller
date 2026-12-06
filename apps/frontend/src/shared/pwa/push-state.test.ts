import { describe, expect, it } from 'vitest'
import { pushState, type PushEnv } from './push-state'

const base: PushEnv = {
  serverEnabled: true,
  isSecureContext: true,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  isIos: false,
  isAppMode: false,
  permission: 'default',
  hasSubscription: false,
}

describe('pushState (spec §4.4)', () => {
  it('servidor sin push → disabled-server, aunque el navegador lo admita', () => {
    expect(pushState({ ...base, serverEnabled: false, permission: 'granted', hasSubscription: true })).toBe(
      'disabled-server',
    )
  })

  it('iPhone sin instalar → ios-needs-install (aunque no haya PushManager)', () => {
    expect(pushState({ ...base, isIos: true, hasPushManager: false })).toBe('ios-needs-install')
  })

  it('iPhone instalado sigue el flujo normal', () => {
    expect(pushState({ ...base, isIos: true, isAppMode: true })).toBe('default')
  })

  it('sin PushManager → unsupported', () => {
    expect(pushState({ ...base, hasPushManager: false })).toBe('unsupported')
  })

  it('sin service worker, sin Notification o sin contexto seguro → unsupported', () => {
    expect(pushState({ ...base, hasServiceWorker: false })).toBe('unsupported')
    expect(pushState({ ...base, hasNotification: false })).toBe('unsupported')
    expect(pushState({ ...base, isSecureContext: false })).toBe('unsupported')
  })

  it('permiso denegado → denied', () => {
    expect(pushState({ ...base, permission: 'denied', hasSubscription: true })).toBe('denied')
  })

  it('permiso sin pedir → default', () => {
    expect(pushState(base)).toBe('default')
  })

  it('permiso concedido sin suscripción → granted-unsubscribed', () => {
    expect(pushState({ ...base, permission: 'granted' })).toBe('granted-unsubscribed')
  })

  it('permiso concedido con suscripción → subscribed', () => {
    expect(pushState({ ...base, permission: 'granted', hasSubscription: true })).toBe('subscribed')
  })
})
