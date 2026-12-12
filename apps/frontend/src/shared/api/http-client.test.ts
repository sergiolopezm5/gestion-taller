// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, getErrorMessage, httpBlobRequest, httpRequest } from '@/shared/api/http-client'
import {
  SESSION_EXPIRED_MESSAGE,
  clearSessionExpiredNotice,
  hasSessionExpiredNotice,
  onSessionExpired,
} from '@/shared/api/session-expiry'
import { getToken, setToken } from '@/shared/lib/storage'

function unauthorized() {
  return new Response(JSON.stringify({ statusCode: 401, message: 'Unauthorized' }), { status: 401 })
}

describe('httpRequest ante un 401 (T-0056)', () => {
  let events: number
  let stopListening: () => void

  beforeEach(() => {
    localStorage.clear()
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
    setToken('token-a')
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()))

    const error = await httpRequest('/work-orders').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(401)
    expect((error as ApiError).message).toBe(SESSION_EXPIRED_MESSAGE)
    expect(getToken()).toBeNull()
    expect(events).toBe(1)
    expect(hasSessionExpiredNotice()).toBe(true)
  })

  it('también en las descargas (httpBlobRequest)', async () => {
    setToken('token-a')
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()))

    await expect(httpBlobRequest('/documents/1/pdf')).rejects.toThrow(SESSION_EXPIRED_MESSAGE)
    expect(getToken()).toBeNull()
    expect(events).toBe(1)
  })

  it('el 401 del login (auth: false) no cierra nada: son credenciales malas', async () => {
    setToken('token-a')
    const fetchMock = vi.fn(async () => unauthorized())
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      httpRequest('/auth/login', { method: 'POST', body: { email: 'a', password: 'b' }, auth: false }),
    ).rejects.toBeInstanceOf(ApiError)

    expect(getToken()).toBe('token-a')
    expect(events).toBe(0)
    expect(hasSessionExpiredNotice()).toBe(false)
    const headers = new Headers((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers)
    expect(headers.has('Authorization')).toBe(false)
  })

  it('varios 401 a la vez dan un solo aviso', async () => {
    setToken('token-a')
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()))

    const results = await Promise.allSettled([httpRequest('/a'), httpRequest('/b'), httpRequest('/c')])

    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(events).toBe(1)
  })

  it('un 401 tardío del token anterior no cierra la sesión nueva', async () => {
    setToken('token-viejo')
    let respond: (response: Response) => void = () => undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (respond = resolve))),
    )

    const pending = httpRequest('/lento').catch(() => undefined)
    setToken('token-nuevo')
    respond(unauthorized())
    await pending

    expect(getToken()).toBe('token-nuevo')
    expect(events).toBe(0)
  })

  it('sin token no hay sesión que cerrar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()))
    await expect(httpRequest('/me')).rejects.toBeInstanceOf(ApiError)
    expect(events).toBe(0)
  })

  it('otros errores conservan el mensaje del servidor', async () => {
    setToken('token-a')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ message: 'No encontrado' }), { status: 404 })),
    )
    await expect(httpRequest('/x')).rejects.toThrow('No encontrado')
    expect(getToken()).toBe('token-a')
    expect(events).toBe(0)
  })
})

describe('getErrorMessage', () => {
  it('nunca enseña «Unauthorized»', () => {
    const error = new ApiError('Unauthorized', 401, { statusCode: 401, message: 'Unauthorized' })
    expect(getErrorMessage(error)).toBe(SESSION_EXPIRED_MESSAGE)
  })
})
