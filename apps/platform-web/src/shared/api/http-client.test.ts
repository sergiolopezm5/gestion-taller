import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, getErrorMessage, httpRequest, isReauthRequired } from './http-client'

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubFetch(status = 200, body: unknown = { ok: true }) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function lastInit(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls[0] as unknown as [string, RequestInit]
}

describe('httpRequest: cabecera anti-CSRF', () => {
  it('no manda X-Platform-Request en GET (ni por defecto ni explícito)', async () => {
    const fetchMock = stubFetch()
    await httpRequest('/team')
    await httpRequest('/audit', { method: 'GET' })
    for (const [, init] of fetchMock.mock.calls as unknown as [string, RequestInit][]) {
      expect(new Headers(init.headers).has('X-Platform-Request')).toBe(false)
    }
  })

  it.each(['POST', 'PATCH', 'PUT', 'DELETE', 'post'])('manda X-Platform-Request: 1 en %s', async (method) => {
    const fetchMock = stubFetch()
    await httpRequest('/team/x', { method, body: { a: 1 } })
    expect(new Headers(lastInit(fetchMock)[1].headers).get('X-Platform-Request')).toBe('1')
  })

  it('usa cookie de sesión del mismo origen y serializa el cuerpo como JSON', async () => {
    const fetchMock = stubFetch()
    await httpRequest('/auth/login', { method: 'POST', body: { email: 'a@b.co' } })
    const [, init] = lastInit(fetchMock)
    expect(init.credentials).toBe('same-origin')
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json')
    expect(init.body).toBe('{"email":"a@b.co"}')
  })
})

describe('httpRequest: errores', () => {
  it('lanza ApiError con status, code y retryAfter del cuerpo', async () => {
    stubFetch(423, { code: 'ACCOUNT_LOCKED', message: 'Bloqueada', retryAfter: 90 })
    const error = await httpRequest('/auth/login', { method: 'POST', body: {} }).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 423, code: 'ACCOUNT_LOCKED', retryAfter: 90 })
    expect(getErrorMessage(error)).toContain('2 min')
  })

  it('reconoce REAUTH_REQUIRED solo con 403 y ese código', async () => {
    stubFetch(403, { code: 'REAUTH_REQUIRED', message: 'x' })
    const reauth = await httpRequest('/team', { method: 'POST', body: {} }).catch((e) => e)
    expect(isReauthRequired(reauth)).toBe(true)
    expect(isReauthRequired(new ApiError('x', 403, { code: 'TOTP_INVALID' }))).toBe(false)
    expect(isReauthRequired(new Error('x'))).toBe(false)
  })

  it('no filtra un cuerpo que no es JSON como HTML: lo trata como texto en el mensaje por defecto', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<script>alert(1)</script>', { status: 500 })))
    const error = (await httpRequest('/x').catch((e) => e)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.message).not.toContain('<script>')
  })
})
