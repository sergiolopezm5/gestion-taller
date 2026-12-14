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

describe('refreshSession: declara la app instalada (T-0075, D-436)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearAccessToken()
  })

  function stubFetch() {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ access_token: 'nuevo' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  function standalone(value: boolean) {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: value && query === '(display-mode: standalone)' }))
  }

  it.each([
    ['en la PWA instalada', true],
    ['en el navegador', false],
  ])('%s manda isApp=%s en el cuerpo JSON', async (_n, isApp) => {
    standalone(isApp)
    const fetchMock = stubFetch()
    await expect(refreshSession()).resolves.toEqual({ status: 'ok', token: 'nuevo' })
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('include')
    expect(init.headers).toMatchObject({ 'X-Requested-With': 'gestion-taller', 'Content-Type': 'application/json' })
    expect(JSON.parse(String(init.body))).toEqual({ isApp })
  })
})
