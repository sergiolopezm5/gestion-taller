// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PublicOnly, RequireAuth } from '@/app/route-guards'
import { LoginForm } from '@/features/auth/components/login-form'
import { AFTER_LOGIN_KEY } from '@/features/auth/lib/after-login'
import { AuthProvider, useAuth } from '@/features/auth/model/auth-store'
import { httpRequest } from '@/shared/api/http-client'
import { clearSessionExpiredNotice, expireSession, hasSessionExpiredNotice } from '@/shared/api/session-expiry'
import { clearAccessToken, getAccessToken, setAccessToken } from '@/shared/api/access-token'
import { draftKey, unblockDraftWrites, writeDraft } from '@/shared/forms/form-draft-storage'
import { fakeJwt } from '@/test/jwt-fixture'

const BANNER = 'Tu sesión ha caducado. Vuelve a entrar.'
const ME = { user: { userId: 'u1', tenantId: 't1', role: 'ADMIN' } }

type Handler = (path: string, init: RequestInit) => Response | Promise<Response>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

/** `fetch` simulado por ruta; cuenta las llamadas. */
function mockApi(handler: Handler) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(String(url), 'http://localhost').pathname
      calls.push(path)
      return handler(path, init)
    }),
  )
  return calls
}

function WorkOrderPage() {
  return (
    <div>
      <h1>OT abc</h1>
      <button type="button" onClick={() => void httpRequest('/work-orders/abc', { method: 'PATCH' }).catch(() => undefined)}>
        Guardar
      </button>
    </div>
  )
}

/** Ruta actual del router en memoria (los routers de datos no van en jsdom: `Request` con `AbortSignal`). */
function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>
}

function currentPath() {
  return screen.getByTestId('location').textContent
}

function renderApp(initialPath: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <LocationProbe />
          <Routes>
            <Route
              path="/login"
              element={
                <PublicOnly>
                  <LoginForm />
                </PublicOnly>
              }
            />
            <Route
              path="/"
              element={
                <RequireAuth>
                  <Outlet />
                </RequireAuth>
              }
            >
              <Route path="work-orders/:id" element={<WorkOrderPage />} />
              <Route path="schedule" element={<h1>Agenda</h1>} />
              <Route path="dashboard" element={<h1>Inicio</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('sesión caducada → login (T-0056)', () => {
  beforeEach(() => {
    clearAccessToken()
    localStorage.clear()
    sessionStorage.clear()
    clearSessionExpiredNotice()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('un 401 a media sesión lleva al login con el aviso, guarda la ruta y al entrar vuelve a ella', async () => {
    const token = fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 3600 })
    setAccessToken(token)
    mockApi((path) => {
      if (path === '/me') return getAccessToken() ? json(ME) : json({ message: 'Unauthorized' }, 401)
      if (path === '/auth/refresh') return json({ message: 'Unauthorized' }, 401)
      if (path === '/auth/login') return json({ access_token: fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 3600 }) })
      return json({ statusCode: 401, message: 'Unauthorized' }, 401)
    })
    renderApp('/work-orders/abc')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('status')).toHaveTextContent(BANNER)
    expect(currentPath()).toBe('/login')
    expect(getAccessToken()).toBeNull()
    expect(sessionStorage.getItem(AFTER_LOGIN_KEY)).toBe('/work-orders/abc')
    expect(screen.queryByText(/Unauthorized/)).toBeNull()

    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@taller.es')
    await user.type(screen.getByLabelText('Contraseña'), 'secreta')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('heading', { name: 'OT abc' })).toBeInTheDocument()
    expect(currentPath()).toBe('/work-orders/abc')
    expect(hasSessionExpiredNotice()).toBe(false)
    expect(screen.queryByText(BANNER)).toBeNull()
  })

  it('el 401 del login (credenciales malas) no enseña el aviso de sesión caducada', async () => {
    mockApi(() => json({ statusCode: 401, message: 'Unauthorized' }, 401))
    renderApp('/login')
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@taller.es')
    await user.type(screen.getByLabelText('Contraseña'), 'mala')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido iniciar sesión')
    expect(screen.queryByText(BANNER)).toBeNull()
    expect(hasSessionExpiredNotice()).toBe(false)
  })

  it('al volver a la pestaña con el token caducado va al login sin esperar a una petición', async () => {
    const start = Date.now()
    setAccessToken(fakeJwt({ sub: 'u1', exp: start / 1000 + 60 }))
    const calls = mockApi((path) => (path === '/me' ? json(ME) : path === '/auth/refresh' ? json({ message: 'Unauthorized' }, 401) : json({}, 200)))
    renderApp('/schedule')
    await waitFor(() => expect(calls).toContain('/me'))
    await waitFor(() => expect(currentPath()).toBe('/schedule'))
    const before = calls.length

    vi.spyOn(Date, 'now').mockReturnValue(start + 120_000)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))

    expect(await screen.findByRole('status')).toHaveTextContent(BANNER)
    expect(currentPath()).toBe('/login')
    expect(getAccessToken()).toBeNull()
    expect(sessionStorage.getItem(AFTER_LOGIN_KEY)).toBe('/schedule')
    // Solo el intento de renovar (401): ninguna petición de datos.
    expect(calls.slice(before)).toEqual(['/auth/refresh'])
  })

  it('al arrancar con el token ya caducado va directo al login', async () => {
    setAccessToken(fakeJwt({ sub: 'u1', exp: Date.now() / 1000 - 10 }))
    mockApi((path) => (path === '/me' || path === '/auth/refresh' ? json({ message: 'Unauthorized' }, 401) : json({})))
    renderApp('/work-orders/abc')

    expect(await screen.findByRole('status')).toHaveTextContent(BANNER)
    expect(currentPath()).toBe('/login')
    expect(sessionStorage.getItem(AFTER_LOGIN_KEY)).toBe('/work-orders/abc')
  })

  it('si otra pestaña cerró la sesión (BroadcastChannel), esta también va al login sin aviso', async () => {
    setAccessToken(fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 3600 }))
    mockApi((path) => (path === '/me' ? json(ME) : json({})))
    renderApp('/schedule')
    expect(await screen.findByRole('heading', { name: 'Agenda' })).toBeInTheDocument()

    const other = new BroadcastChannel('gestion-taller-auth')
    other.postMessage({ type: 'logout' })
    other.close()

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(currentPath()).toBe('/login')
    expect(getAccessToken()).toBeNull()
    expect(screen.queryByText(BANNER)).toBeNull()
  })
})

describe('arranque sin token de acceso (T-0064)', () => {
  beforeEach(() => {
    clearAccessToken()
    localStorage.clear()
    sessionStorage.clear()
    clearSessionExpiredNotice()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('intenta renovar con la cookie antes de ir al login y entra sin pasar por él', async () => {
    const calls = mockApi((path) => {
      if (path === '/auth/refresh') return json({ access_token: fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 900 }) })
      if (path === '/me') return json(ME)
      return json({})
    })
    renderApp('/schedule')

    expect(await screen.findByRole('heading', { name: 'Agenda' })).toBeInTheDocument()
    expect(calls.filter((path) => path === '/auth/refresh')).toHaveLength(1)
    expect(currentPath()).toBe('/schedule')
  })

  it('refresh 401: al login sin el aviso de sesión caducada', async () => {
    mockApi((path) => (path === '/auth/refresh' ? json({ message: 'Unauthorized' }, 401) : json({})))
    renderApp('/schedule')

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(currentPath()).toBe('/login')
    expect(screen.queryByText(BANNER)).toBeNull()
    expect(hasSessionExpiredNotice()).toBe(false)
  })

  it('refresh con fallo pasajero: no manda al login mientras reintenta y entra cuando se recupera', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let attempts = 0
    mockApi((path) => {
      if (path === '/auth/refresh') {
        attempts += 1
        return attempts === 1
          ? json({}, 503)
          : json({ access_token: fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 900 }) })
      }
      return path === '/me' ? json(ME) : json({})
    })
    renderApp('/schedule')

    await waitFor(() => expect(attempts).toBe(1))
    expect(currentPath()).toBe('/schedule')
    await vi.advanceTimersByTimeAsync(2500)

    expect(await screen.findByRole('heading', { name: 'Agenda' })).toBeInTheDocument()
    expect(attempts).toBe(2)
    vi.useRealTimers()
  })

  it('en /tv/ no intenta renovar', async () => {
    window.history.pushState({}, '', '/tv/abc')
    const calls = mockApi(() => json({}))
    renderApp('/login')
    await screen.findByRole('button', { name: 'Entrar' })
    expect(calls).not.toContain('/auth/refresh')
    window.history.pushState({}, '', '/')
  })

  it('borra el token heredado de localStorage', async () => {
    localStorage.setItem('gestion_taller_token', 'viejo')
    const { purgeLegacyToken } = await import('@/shared/api/access-token')
    purgeLegacyToken()
    expect(localStorage.getItem('gestion_taller_token')).toBeNull()
  })

  it('cerrar sesión llama a /auth/logout y avisa a las otras pestañas', async () => {
    setAccessToken(fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 3600 }))
    const calls = mockApi((path) => (path === '/me' ? json(ME) : path === '/auth/logout' ? new Response(null, { status: 204 }) : json({})))
    const received: unknown[] = []
    const other = new BroadcastChannel('gestion-taller-auth')
    other.onmessage = (event) => received.push(event.data)
    function LogoutButton() {
      const { logout } = useAuth()
      return (
        <button type="button" onClick={() => void logout()}>
          Salir
        </button>
      )
    }
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <LogoutButton />
        </AuthProvider>
      </QueryClientProvider>,
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Salir' }))

    await waitFor(() => expect(calls).toContain('/auth/logout'))
    await waitFor(() => expect(received).toEqual([{ type: 'logout' }]))
    expect(getAccessToken()).toBeNull()
    other.close()
  })
  it('cerrar sesión borra los borradores del usuario y bloquea escribir otros (T-0080)', async () => {
    setAccessToken(fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 3600 }))
    unblockDraftWrites()
    mockApi((path) => (path === '/me' ? json(ME) : path === '/auth/logout' ? new Response(null, { status: 204 }) : json({})))
    const mine = { tenantId: 't1', userId: 'u1', form: 'work-order-create' }
    const other = { tenantId: 't1', userId: 'u2', form: 'work-order-create' }
    expect(writeDraft(mine, 1, { values: { title: 'a' } })).toBe('saved')
    writeDraft(other, 1, { values: { title: 'b' } })
    function LogoutButton() {
      const { logout, user } = useAuth()
      return (
        <button type="button" disabled={!user} onClick={() => void logout()}>
          Salir
        </button>
      )
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <LogoutButton />
        </AuthProvider>
      </QueryClientProvider>,
    )
    const button = await screen.findByRole('button', { name: 'Salir' })
    await waitFor(() => expect(button).toBeEnabled())
    await userEvent.setup().click(button)
    await waitFor(() => expect(localStorage.getItem(draftKey(mine))).toBeNull())
    expect(localStorage.getItem(draftKey(other))).not.toBeNull()
    // Un flush tardío ya no escribe.
    expect(writeDraft(mine, 1, { values: { title: 'tarde' } })).toBe('blocked')
  })

  it('cerrar sesión borra los borradores antes de esperar al servidor: si se corta, no quedan (T-0080, security P2)', async () => {
    setAccessToken(fakeJwt({ sub: 'u1', tenantId: 't1', exp: Date.now() / 1000 + 3600 }))
    unblockDraftWrites()
    // `/auth/logout` no contesta nunca: el cierre se queda a medias.
    mockApi((path) => (path === '/me' ? json(ME) : path === '/auth/logout' ? new Promise<Response>(() => {}) : json({})))
    const mine = { tenantId: 't1', userId: 'u1', form: 'work-order-create' }
    writeDraft(mine, 1, { values: { title: 'a' } })
    function LogoutButton() {
      const { logout, user } = useAuth()
      return (
        <button type="button" disabled={!user} onClick={() => void logout()}>
          Salir
        </button>
      )
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <LogoutButton />
        </AuthProvider>
      </QueryClientProvider>,
    )
    const button = await screen.findByRole('button', { name: 'Salir' })
    await waitFor(() => expect(button).toBeEnabled())
    await userEvent.setup().click(button)
    expect(localStorage.getItem(draftKey(mine))).toBeNull()
    expect(writeDraft(mine, 1, { values: { title: 'tarde' } })).toBe('blocked')
  })

  it('si otra pestaña cierra la sesión (BroadcastChannel), esta borra los borradores del usuario y bloquea (T-0080)', async () => {
    setAccessToken(fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 3600 }))
    unblockDraftWrites()
    mockApi((path) => (path === '/me' ? json(ME) : json({})))
    const mine = { tenantId: 't1', userId: 'u1', form: 'work-order-create' }
    function WhoAmI() {
      const { user } = useAuth()
      return <span>{user ? 'dentro' : 'fuera'}</span>
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <WhoAmI />
        </AuthProvider>
      </QueryClientProvider>,
    )
    await screen.findByText('dentro')
    // La otra pestaña ya borró, pero esta escribió entre medias (debounce o `pagehide`).
    writeDraft(mine, 1, { values: { title: 'a' } })
    const other = new BroadcastChannel('gestion-taller-auth')
    other.postMessage({ type: 'logout' })
    other.close()
    await waitFor(() => expect(localStorage.getItem(draftKey(mine))).toBeNull())
    expect(writeDraft(mine, 1, { values: { title: 'tarde' } })).toBe('blocked')
  })

  it('la sesión caducada no toca los borradores (T-0080)', async () => {
    const token = fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 3600 })
    setAccessToken(token)
    unblockDraftWrites()
    mockApi((path) => (path === '/me' ? json(ME) : json({})))
    const mine = { tenantId: 't1', userId: 'u1', form: 'work-order-create' }
    writeDraft(mine, 1, { values: { title: 'a' } })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <span>Dentro</span>
        </AuthProvider>
      </QueryClientProvider>,
    )
    expireSession(token)
    await waitFor(() => expect(getAccessToken()).toBeNull())
    expect(localStorage.getItem(draftKey(mine))).not.toBeNull()
    expect(writeDraft(mine, 1, { values: { title: 'b' } })).toBe('saved')
  })

  it('si /auth/logout falla, lo reintenta una vez y cierra igual (SEC-50)', async () => {
    setAccessToken(fakeJwt({ sub: 'u1', exp: Date.now() / 1000 + 3600 }))
    let logoutCalls = 0
    mockApi((path) => {
      if (path === '/me') return json(ME)
      if (path === '/auth/logout') {
        logoutCalls += 1
        return logoutCalls === 1 ? new Response(null, { status: 503 }) : new Response(null, { status: 204 })
      }
      return json({})
    })
    function LogoutButton() {
      const { logout } = useAuth()
      return (
        <button type="button" onClick={() => void logout()}>
          Salir
        </button>
      )
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <LogoutButton />
        </AuthProvider>
      </QueryClientProvider>,
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Salir' }))

    await waitFor(() => expect(logoutCalls).toBe(2), { timeout: 3000 })
    await waitFor(() => expect(getAccessToken()).toBeNull())
  })
})
