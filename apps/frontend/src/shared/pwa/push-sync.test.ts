import { describe, expect, it } from 'vitest'
import { base64UrlToBytes, resyncAction, sameKey, type ResyncEnv } from './push-sync'

function keyOf(fill: number): { b64: string; buffer: ArrayBuffer } {
  const bytes = new Uint8Array(65).fill(fill)
  bytes[0] = 4
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return { b64, buffer: bytes.buffer }
}

const current = keyOf(0xfb)
const rotated = keyOf(0x11)

const base: ResyncEnv = {
  serverEnabled: true,
  serverKey: current.b64,
  permission: 'granted',
  hasSubscription: true,
  subscriptionKey: current.buffer,
}

describe('base64UrlToBytes y sameKey', () => {
  it('decodifica base64url con - y _ y sin relleno', () => {
    const bytes = base64UrlToBytes(current.b64)
    expect(bytes?.length).toBe(65)
    expect(sameKey(current.buffer, bytes!)).toBe(true)
    expect(sameKey(rotated.buffer, bytes!)).toBe(false)
  })

  it('rechaza lo que no es base64url', () => {
    expect(base64UrlToBytes('a+b/c=')).toBeNull()
  })
})

describe('resyncAction (D-265)', () => {
  it('misma clave → reenviar (upsert)', () => {
    expect(resyncAction(base)).toBe('resend')
  })

  it('clave VAPID rotada → volver a suscribir', () => {
    expect(resyncAction({ ...base, serverKey: rotated.b64 })).toBe('resubscribe')
  })

  it('el navegador no expone la clave → reenviar', () => {
    expect(resyncAction({ ...base, subscriptionKey: null })).toBe('resend')
  })

  it('sin push en el servidor → nada', () => {
    expect(resyncAction({ ...base, serverEnabled: false })).toBe('none')
    expect(resyncAction({ ...base, serverKey: null })).toBe('none')
  })

  it('sin permiso concedido → nada (no se pide permiso)', () => {
    expect(resyncAction({ ...base, permission: 'default' })).toBe('none')
    expect(resyncAction({ ...base, permission: 'denied' })).toBe('none')
  })

  it('sin suscripción → nada', () => {
    expect(resyncAction({ ...base, hasSubscription: false, subscriptionKey: null })).toBe('none')
  })
})
