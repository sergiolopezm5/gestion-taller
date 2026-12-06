import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/shared/api/http-client'
import { registerSubscription } from './push-client'

const KEY = new Uint8Array(65).fill(4) as Uint8Array<ArrayBuffer>

function fakeSubscription(endpoint: string) {
  return {
    endpoint,
    unsubscribe: vi.fn(async () => true),
    toJSON: () => ({ endpoint, keys: { p256dh: `p-${endpoint}`, auth: `a-${endpoint}` } }),
  }
}

function fakePushManager(endpoints: string[]) {
  const created: ReturnType<typeof fakeSubscription>[] = []
  return {
    created,
    getSubscription: vi.fn(async () => null),
    subscribe: vi.fn(async () => {
      const subscription = fakeSubscription(endpoints[created.length] ?? 'extra')
      created.push(subscription)
      return subscription as unknown as PushSubscription
    }),
  }
}

describe('registerSubscription (409 → nueva suscripción, D-270)', () => {
  it('suscribe con userVisibleOnly y la clave del servidor, y lo envía', async () => {
    const pushManager = fakePushManager(['https://push.example/a'])
    const post = vi.fn(async () => ({ ok: true }))
    await registerSubscription(pushManager, KEY, post)
    expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: KEY })
    expect(post).toHaveBeenCalledWith({
      endpoint: 'https://push.example/a',
      keys: { p256dh: 'p-https://push.example/a', auth: 'a-https://push.example/a' },
    })
  })

  it('un 409 da de baja la suscripción y se suscribe otra vez', async () => {
    const pushManager = fakePushManager(['https://push.example/a', 'https://push.example/b'])
    const post = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('conflicto', 409))
      .mockResolvedValueOnce({ ok: true })
    await registerSubscription(pushManager, KEY, post)
    expect(pushManager.created[0].unsubscribe).toHaveBeenCalledTimes(1)
    expect(pushManager.subscribe).toHaveBeenCalledTimes(2)
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ endpoint: 'https://push.example/b' }))
  })

  it('reenvía una suscripción existente sin pedir otra', async () => {
    const pushManager = fakePushManager([])
    const post = vi.fn(async () => ({ ok: true }))
    await registerSubscription(pushManager, KEY, post, fakeSubscription('https://push.example/x'))
    expect(pushManager.subscribe).not.toHaveBeenCalled()
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ endpoint: 'https://push.example/x' }))
  })

  it('otros errores (503, 429, 400) se propagan sin dar de baja', async () => {
    const pushManager = fakePushManager(['https://push.example/a'])
    const post = vi.fn().mockRejectedValue(new ApiError('no', 503))
    await expect(registerSubscription(pushManager, KEY, post)).rejects.toMatchObject({ status: 503 })
    expect(pushManager.created[0].unsubscribe).not.toHaveBeenCalled()
  })
})
