// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, SESSION_RENEW_FAILED_MESSAGE, getErrorMessage, httpBlobRequest, httpRequest } from '@/shared/api/http-client'
import {
  SESSION_EXPIRED_MESSAGE,
  clearSessionExpiredNotice,
  hasSessionExpiredNotice,
  onSessionExpired,
} from '@/shared/api/session-expiry'
import { clearAccessToken, getAccessToken, setAccessToken } from '@/shared/api/access-token'

function unauthorized() {
  return new Response(JSON.stringify({ statusCode: 401, message: 'Unauthorized' }), { status: 401 })
}

describe('httpRequest ante un 401 (T-0056)', () => {
  let events: number
  let stopListening: () => void

  beforeEach(() => {
    clearAccessToken()
    clearSessionExpiredNotice()
    events = 0
    stopListening = onSessionExpired(() => {
      events += 1
    })
  })

  afterEach(() => {
    stopListening()
    vi.unstubAllGlobals()
  })

  it('con sesión: borra el token, avisa una vez y el error va en español', async () => {
    setAccessToken('token-a')
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()))

    const error = await httpRequest('/work-orders').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(401)
    expect((error as ApiError).message).toBe(SESSION_EXPIRED_MESSAGE)
    expect(getAccessToken()).toBeNull()
    expect(events).toBe(1)
    expect(hasSessionExpiredNotice()).toBe(true)
  })

  it('también en las descargas (httpBlobRequest)', async () => {
    setAccessToken('token-a')
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()))

    await expect(httpBlobRequest('/documents/1/pdf')).rejects.toThrow(SESSION_EXPIRED_MESSAGE)
    expect(getAccessToken()).toBeNull()
    expect(events).toBe(1)
  })

  it('el 401 del login (auth: false) no cierra nada: son credenciales malas', async () => {
    setAccessToken('token-a')
    const fetchMock = vi.fn(async () => unauthorized())
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      httpRequest('/auth/login', { method: 'POST', body: { email: 'a', password: 'b' }, auth: false }),
    ).rejects.toBeInstanceOf(ApiError)

    expect(getAccessToken()).toBe('token-a')
    expect(events).toBe(0)
    expect(hasSessionExpiredNotice()).toBe(false)
    const headers = new Headers((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers)
    expect(headers.has('Authorization')).toBe(false)
  })

  it('varios 401 a la vez dan un solo aviso', async () => {
    setAccessToken('token-a')
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()))

    const results = await Promise.allSettled([httpRequest('/a'), httpRequest('/b'), httpRequest('/c')])

    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(events).toBe(1)
  })

  it('un 401 tardío del token anterior no cierra la sesión nueva: reintenta con el nuevo', async () => {
    setAccessToken('token-viejo')
    let respond: (response: Response) => void = () => undefined
    let calls = 0
    const fetchMock = vi.fn(() => {
      calls += 1
      if (calls === 1) return new Promise<Response>((resolve) => (respond = resolve))
      return Promise.resolve(new Response('{}', { status: 200 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    const pending = httpRequest('/lento').catch(() => undefined)
    setAccessToken('token-nuevo')
    respond(unauthorized())
    await pending

    expect(getAccessToken()).toBe('token-nuevo')
    expect(events).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('sin token no hay sesión que cerrar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()))
    await expect(httpRequest('/me')).rejects.toBeInstanceOf(ApiError)
    expect(events).toBe(0)
  })

  it('otros errores conservan el mensaje del servidor', async () => {
    setAccessToken('token-a')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ message: 'No encontrado' }), { status: 404 })),
    )
    await expect(httpRequest('/x')).rejects.toThrow('No encontrado')
    expect(getAccessToken()).toBe('token-a')
    expect(events).toBe(0)
  })
})

function refreshOk(token = 'token-nuevo') {
  return new Response(JSON.stringify({ access_token: token }), { status: 200 })
}

/** `fetch` simulado: el refresh responde `onRefresh`; el resto, 401 con el token viejo y 200 con otro. */
function mockWithRefresh(onRefresh: () => Response | Promise<Response>) {
  const calls: { path: string; auth: string | null; init: RequestInit }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(String(url), 'http://localhost').pathname
      const auth = new Headers(init.headers).get('Authorization')
      calls.push({ path, auth, init })
      if (path === '/auth/refresh') return onRefresh()
      return auth === 'Bearer token-viejo' ? unauthorized() : new Response('{"ok":true}', { status: 200 })
    }),
  )
  return calls
}

describe('renovación de la sesión ante un 401 (T-0064)', () => {
  let events: number
  let stopListening: () => void

  beforeEach(() => {
    clearAccessToken()
    clearSessionExpiredNotice()
    events = 0
    stopListening = onSessionExpired(() => {
      events += 1
    })
  })

  afterEach(() => {
    stopListening()
    vi.unstubAllGlobals()
  })

  it('varios 401 a la vez: una sola llamada a /auth/refresh y todas se reintentan con el token nuevo', async () => {
    setAccessToken('token-viejo')
    const calls = mockWithRefresh(() => refreshOk())

    const results = await Promise.all([httpRequest('/a'), httpRequest('/b'), httpRequest('/c')])

    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }])
    expect(calls.filter((call) => call.path === '/auth/refresh')).toHaveLength(1)
    const retries = calls.filter((call) => call.path !== '/auth/refresh' && call.auth === 'Bearer token-nuevo')
    expect(retries).toHaveLength(3)
    expect(getAccessToken()).toBe('token-nuevo')
    expect(events).toBe(0)
  })

  it('el refresh va con credenciales y la cabecera anti-CSRF, sin Authorization y con solo isApp en el cuerpo', async () => {
    setAccessToken('token-viejo')
    const calls = mockWithRefresh(() => refreshOk())
    await httpRequest('/a')
    const refresh = calls.find((call) => call.path === '/auth/refresh')!
    expect(refresh.init.credentials).toBe('include')
    expect(refresh.init.method).toBe('POST')
    expect(new Headers(refresh.init.headers).get('X-Requested-With')).toBe('gestion-taller')
    expect(refresh.auth).toBeNull()
    expect(JSON.parse(String(refresh.init.body))).toEqual({ isApp: false }) // T-0075, D-436
  })

  it('reintenta una vez un cuerpo JSON y FormData', async () => {
    setAccessToken('token-viejo')
    const calls = mockWithRefresh(() => refreshOk())
    const form = new FormData()
    form.append('a', 'b')
    await httpRequest('/json', { method: 'POST', body: { x: 1 } })
    setAccessToken('token-viejo')
    await httpRequest('/form', { method: 'POST', body: form })
    const json = calls.filter((call) => call.path === '/json')
    const multipart = calls.filter((call) => call.path === '/form')
    expect(json.map((call) => call.init.body)).toEqual(['{"x":1}', '{"x":1}'])
    expect(multipart[1].init.body).toBe(form)
  })

  it('si el reintento da 401 de nuevo, cierra la sesión (sin bucle)', async () => {
    setAccessToken('token-viejo')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        String(url).endsWith('/auth/refresh') ? refreshOk('token-nuevo') : unauthorized(),
      ),
    )
    await expect(httpRequest('/a')).rejects.toThrow(SESSION_EXPIRED_MESSAGE)
    expect(getAccessToken()).toBeNull()
    expect(events).toBe(1)
  })

  it('refresh 401: cierra la sesión con el aviso y un solo evento', async () => {
    setAccessToken('token-viejo')
    mockWithRefresh(() => unauthorized())

    const results = await Promise.allSettled([httpRequest('/a'), httpRequest('/b')])

    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(getAccessToken()).toBeNull()
    expect(events).toBe(1)
    expect(hasSessionExpiredNotice()).toBe(true)
  })

  it('refresh 401: una sola llamada a /auth/refresh y la petición original no se reintenta', async () => {
    setAccessToken('token-viejo')
    const calls = mockWithRefresh(() => unauthorized())
    await expect(httpRequest('/a')).rejects.toThrow(SESSION_EXPIRED_MESSAGE)
    expect(calls.filter((call) => call.path === '/auth/refresh')).toHaveLength(1)
    expect(calls.filter((call) => call.path === '/a')).toHaveLength(1)
    expect(events).toBe(1)
  })

  it('segundo 401 tras el reintento: exactamente una renovación y dos envíos, y cierra la sesión', async () => {
    setAccessToken('token-viejo')
    const paths: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const path = String(url).replace(/^.*(?=\/(a|auth)\b)/, '')
        paths.push(path)
        return path === '/auth/refresh' ? refreshOk('token-nuevo') : unauthorized()
      }),
    )
    await expect(httpRequest('/a')).rejects.toThrow(SESSION_EXPIRED_MESSAGE)
    expect(paths.filter((path) => path === '/auth/refresh')).toHaveLength(1)
    expect(paths.filter((path) => path === '/a')).toHaveLength(2)
    expect(getAccessToken()).toBeNull()
    expect(events).toBe(1)
  })

  it('tras un refresh 401 el single-flight se libera: una sesión nueva puede volver a renovar', async () => {
    setAccessToken('token-viejo')
    mockWithRefresh(() => unauthorized())
    await expect(httpRequest('/a')).rejects.toThrow(SESSION_EXPIRED_MESSAGE)
    setAccessToken('token-viejo')
    const calls = mockWithRefresh(() => refreshOk())
    await expect(httpRequest('/b')).resolves.toEqual({ ok: true })
    expect(calls.filter((call) => call.path === '/auth/refresh')).toHaveLength(1)
  })

  it.each([
    ['429 con Retry-After', () => new Response('', { status: 429, headers: { 'Retry-After': '30' } })],
    ['503', () => new Response('', { status: 503 })],
    ['403', () => new Response('', { status: 403 })],
  ])('refresh %s: no cierra la sesión', async (_name, onRefresh) => {
    setAccessToken('token-viejo')
    mockWithRefresh(onRefresh)

    const error = await httpRequest('/a').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(getErrorMessage(error)).toBe(SESSION_RENEW_FAILED_MESSAGE)
    expect(getAccessToken()).toBe('token-viejo')
    expect(events).toBe(0)
    expect(hasSessionExpiredNotice()).toBe(false)
  })

  it('refresh sin red: no cierra la sesión', async () => {
    setAccessToken('token-viejo')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).endsWith('/auth/refresh')) throw new TypeError('Failed to fetch')
        return unauthorized()
      }),
    )
    await expect(httpRequest('/a')).rejects.toBeInstanceOf(ApiError)
    expect(getAccessToken()).toBe('token-viejo')
    expect(events).toBe(0)
  })

  it('el login y el logout llevan credenciales y la cabecera anti-CSRF', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await httpRequest('/auth/login', { method: 'POST', body: {}, auth: false })
    await httpRequest('/auth/logout', { method: 'POST', auth: false })
    for (const call of fetchMock.mock.calls as unknown as [string, RequestInit][]) {
      expect(call[1].credentials).toBe('include')
      expect(new Headers(call[1].headers).get('X-Requested-With')).toBe('gestion-taller')
    }
  })
})

describe('getErrorMessage', () => {
  it('nunca enseña «Unauthorized»', () => {
    const error = new ApiError('Unauthorized', 401, { statusCode: 401, message: 'Unauthorized' })
    expect(getErrorMessage(error)).toBe(SESSION_EXPIRED_MESSAGE)
  })
})
