import { describe, expect, it } from 'vitest'
import {
  GENERIC_NOTIFICATION,
  notificationFromPayload,
  notificationFromPushData,
  notificationTargetUrl,
  pickWindowClient,
} from './push-notification'

const valid = {
  v: 1,
  kind: 'TEST',
  title: 'Gestión Taller',
  body: 'Aviso de prueba: los avisos funcionan',
  url: '/cuenta/app',
  tag: 'test',
  icon: '/api/public/pwa/abc/icons/icon-192.png?v=2',
}

describe('notificationFromPayload (spec §7.1)', () => {
  it('monta el aviso con badge, icono y url', () => {
    expect(notificationFromPayload(valid)).toEqual({
      title: 'Gestión Taller',
      options: {
        body: 'Aviso de prueba: los avisos funcionan',
        tag: 'test',
        icon: '/api/public/pwa/abc/icons/icon-192.png?v=2',
        badge: '/icons/badge-72.png',
        data: { url: '/cuenta/app' },
      },
    })
  })

  it('v distinto de 1 → genérico', () => {
    expect(notificationFromPayload({ ...valid, v: 2 })).toBe(GENERIC_NOTIFICATION)
    expect(notificationFromPayload({ ...valid, v: '1' })).toBe(GENERIC_NOTIFICATION)
  })

  it('título o texto de más de 120, vacío o no string → genérico', () => {
    expect(notificationFromPayload({ ...valid, title: 'x'.repeat(121) })).toBe(GENERIC_NOTIFICATION)
    expect(notificationFromPayload({ ...valid, body: 'x'.repeat(121) })).toBe(GENERIC_NOTIFICATION)
    expect(notificationFromPayload({ ...valid, title: '' })).toBe(GENERIC_NOTIFICATION)
    expect(notificationFromPayload({ ...valid, body: 3 })).toBe(GENERIC_NOTIFICATION)
  })

  it('tag de 65 → genérico; de 64 vale', () => {
    expect(notificationFromPayload({ ...valid, tag: 't'.repeat(65) })).toBe(GENERIC_NOTIFICATION)
    expect(notificationFromPayload({ ...valid, tag: 't'.repeat(64) }).options.tag).toBe('t'.repeat(64))
  })

  it('sin tag, el aviso no lleva tag', () => {
    const noTag: Record<string, unknown> = { ...valid }
    delete noTag.tag
    expect(notificationFromPayload(noTag).options).not.toHaveProperty('tag')
  })

  it('icono externo o raro → se omite y queda el genérico', () => {
    for (const icon of [
      'https://evil.com/i.png',
      '//evil.com/i.png',
      '/api/other.png',
      '/icons/../api/push/config',
      '/icons/%2e%2e/api/x',
      'javascript:x',
      42,
    ]) {
      expect(notificationFromPayload({ ...valid, icon }).options.icon).toBe('/icons/default-192.png')
    }
    expect(notificationFromPayload({ ...valid, icon: '/icons/default-192.png' }).options.icon).toBe(
      '/icons/default-192.png',
    )
  })

  it('url fuera de la lista → /', () => {
    expect(notificationFromPayload({ ...valid, url: 'https://evil.com' }).options.data.url).toBe('/')
    expect(notificationFromPayload({ ...valid, url: '/settings/users' }).options.data.url).toBe('/')
  })

  it('payload que no es objeto → genérico', () => {
    for (const payload of [null, undefined, 'hola', 1, []]) {
      expect(notificationFromPayload(payload)).toBe(GENERIC_NOTIFICATION)
    }
  })
})

describe('notificationFromPushData', () => {
  it('sin datos → genérico', () => {
    expect(notificationFromPushData(null)).toBe(GENERIC_NOTIFICATION)
  })

  it('JSON roto → genérico', () => {
    expect(
      notificationFromPushData({
        json: () => {
          throw new SyntaxError('Unexpected token')
        },
      }),
    ).toBe(GENERIC_NOTIFICATION)
  })

  it('JSON válido → su aviso', () => {
    expect(notificationFromPushData({ json: () => valid }).title).toBe('Gestión Taller')
  })

  it('el genérico lleva a / y dice «Tienes un aviso nuevo»', () => {
    expect(GENERIC_NOTIFICATION.title).toBe('Gestión Taller')
    expect(GENERIC_NOTIFICATION.options.body).toBe('Tienes un aviso nuevo')
    expect(GENERIC_NOTIFICATION.options.data.url).toBe('/')
  })
})

describe('notificationTargetUrl (se valida otra vez al tocar)', () => {
  it('valida la url de data', () => {
    expect(notificationTargetUrl({ url: '/asistente/por-aprobar' })).toBe('/asistente/por-aprobar')
    expect(notificationTargetUrl({ url: '//evil.com' })).toBe('/')
    expect(notificationTargetUrl(null)).toBe('/')
    expect(notificationTargetUrl('x')).toBe('/')
  })
})

describe('pickWindowClient (notificationclick)', () => {
  const origin = 'https://taller.example'

  it('ignora las ventanas de la TV', () => {
    const tv = { url: `${origin}/tv/abc`, focused: true }
    expect(pickWindowClient([tv], origin)).toBeNull()
    const app = { url: `${origin}/dashboard`, focused: false }
    expect(pickWindowClient([tv, app], origin)).toBe(app)
  })

  it('ignora otros orígenes y URLs rotas', () => {
    expect(pickWindowClient([{ url: 'https://evil.com/dashboard' }, { url: 'no-url' }], origin)).toBeNull()
  })

  it('prefiere la ventana con el foco', () => {
    const a = { url: `${origin}/dashboard`, focused: false }
    const b = { url: `${origin}/workflow`, focused: true }
    expect(pickWindowClient([a, b], origin)).toBe(b)
  })

  it('sin ventanas → null', () => {
    expect(pickWindowClient([], origin)).toBeNull()
  })
})
