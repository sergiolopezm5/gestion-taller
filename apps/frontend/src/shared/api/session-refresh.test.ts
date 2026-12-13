// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { refreshSession, withSessionLock } from '@/shared/api/session-refresh'
import { clearAccessToken } from '@/shared/api/access-token'

describe('withSessionLock (SEC-50)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearAccessToken()
  })

  it('espera a la renovación en vuelo antes de ejecutar la tarea (el logout no se cruza con un refresh)', async () => {
    const order: string[] = []
    let releaseRefresh: () => void = () => undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            releaseRefresh = () => {
              order.push('refresh')
              resolve(new Response(JSON.stringify({ access_token: 'nuevo' }), { status: 200 }))
            }
          }),
      ),
    )

    const refresh = refreshSession()
    const task = withSessionLock(async () => {
      order.push('logout')
    })
    await Promise.resolve()
    expect(order).toEqual([])

    releaseRefresh()
    await Promise.all([refresh, task])
    expect(order).toEqual(['refresh', 'logout'])
  })
})
