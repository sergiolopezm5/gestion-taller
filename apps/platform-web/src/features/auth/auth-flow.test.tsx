import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp } from '@/test/render-app'

afterEach(() => {
  vi.unstubAllGlobals()
})

const owner = { id: 'u1', email: 'dueno@example.com', name: 'Ana', role: 'OWNER' }
const support = { id: 'u2', email: 'soporte@example.com', name: 'Luis', role: 'SUPPORT' }

describe('login y 2FA', () => {
  it('lleva del login al código TOTP y de ahí a Inicio, con cabecera anti-CSRF', async () => {
    let loggedIn = false
    const fetchMock = mockApi({
      'POST /auth/login': () => ({ body: { next: 'totp' } }),
      'POST /auth/totp': () => {
        loggedIn = true
        return { body: { ok: true } }
      },
      'GET /overview': () => ({ body: { clients: {}, instances: {}, tenants: {} } }),
      'GET /auth/me': () => (loggedIn ? { body: owner } : { status: 401, body: { message: 'Sin sesión' } }),
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(screen.getByLabelText('Correo electrónico'), 'dueno@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'una-clave-larga')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))

    await user.type(await screen.findByLabelText('Código de verificación'), '123456')
    await user.click(screen.getByRole('button', { name: 'Verificar' }))

    expect(await screen.findByRole('heading', { name: 'Inicio' })).toBeInTheDocument()

    const loginCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/auth/login'))
    const init = loginCall?.[1] as RequestInit
    expect(init.credentials).toBe('same-origin')
    expect(new Headers(init.headers).get('X-Platform-Request')).toBe('1')
    expect(JSON.parse(String(init.body))).toEqual({ email: 'dueno@example.com', password: 'una-clave-larga' })
  })

  it('muestra el error de la API sin avanzar cuando el código es incorrecto', async () => {
    mockApi({
      'POST /auth/login': () => ({ body: { next: 'totp' } }),
      'POST /auth/totp': () => ({ status: 401, body: { message: 'Código incorrecto.' } }),
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(screen.getByLabelText('Correo electrónico'), 'dueno@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'una-clave-larga')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.type(await screen.findByLabelText('Código de verificación'), '000000')
    await user.click(screen.getByRole('button', { name: 'Verificar' }))

    expect(await screen.findByText('Código incorrecto.')).toBeInTheDocument()
  })

  it('permite entrar con un código de recuperación', async () => {
    const fetchMock = mockApi({
      'POST /auth/login': () => ({ body: { next: 'totp' } }),
      'POST /auth/totp': () => ({ body: { ok: true } }),
      'GET /overview': () => ({ body: { clients: {}, instances: {}, tenants: {} } }),
      'GET /auth/me': () => ({ body: owner }),
    })
    const user = userEvent.setup()
    renderApp('/login')
    await user.type(screen.getByLabelText('Correo electrónico'), 'dueno@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'una-clave-larga')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))

    await user.click(await screen.findByRole('button', { name: 'Usar un código de recuperación' }))
    await user.type(screen.getByLabelText('Código de recuperación'), 'abcd-efgh')
    await user.click(screen.getByRole('button', { name: 'Verificar' }))

    await screen.findByRole('heading', { name: 'Inicio' })
    const totpCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/auth/totp'))
    expect(JSON.parse(String((totpCall?.[1] as RequestInit).body))).toEqual({ recoveryCode: 'abcd-efgh' })
  })
})

describe('navegación por rol', () => {
  it('no muestra el enlace a Equipo a SUPPORT y redirige /equipo a Inicio', async () => {
    mockApi({ 'GET /auth/me': () => ({ body: support }), 'GET /overview': () => ({ body: { clients: {}, instances: {}, tenants: {} } }), })
    const { router } = renderApp('/equipo')

    expect(await screen.findByRole('heading', { name: 'Inicio' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Equipo' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Auditoría' })).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('muestra Equipo al OWNER', async () => {
    mockApi({ 'GET /auth/me': () => ({ body: owner }), 'GET /overview': () => ({ body: { clients: {}, instances: {}, tenants: {} } }), })
    renderApp('/')
    expect(await screen.findByRole('link', { name: 'Equipo' })).toBeInTheDocument()
  })

  it('sin sesión lleva a /login', async () => {
    mockApi({ 'GET /auth/me': () => ({ status: 401, body: { message: 'Sin sesión' } }) })
    const { router } = renderApp('/auditoria')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
