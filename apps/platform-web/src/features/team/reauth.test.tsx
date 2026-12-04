import { afterEach, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp } from '@/test/render-app'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('pide el TOTP cuando la API exige re-autenticación y reintenta la acción', async () => {
  let reauthed = false
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: { id: 'u1', email: 'a@example.com', name: 'Ana', role: 'OWNER' } }),
    'GET /team': () => ({
      body: [
        { id: 'u1', email: 'a@example.com', name: 'Ana', role: 'OWNER', active: true },
        { id: 'u2', email: 'b@example.com', name: 'Luis', role: 'SUPPORT', active: true },
      ],
    }),
    'POST /auth/reauth': () => {
      reauthed = true
      return { body: { ok: true } }
    },
    'POST /team/u2/deactivate': () =>
      reauthed ? { body: { ok: true } } : { status: 403, body: { code: 'REAUTH_REQUIRED', message: 'Confirma tu identidad.' } },
  })
  const user = userEvent.setup()
  renderApp('/equipo')

  const row = (await screen.findByText('Luis')).closest('tr') as HTMLElement
  await user.click(within(row).getByRole('button', { name: 'Desactivar' }))
  await user.click(await screen.findByRole('button', { name: 'Desactivar', hidden: false }))

  await user.type(await screen.findByLabelText('Código de verificación'), '123456')
  await user.click(screen.getByRole('button', { name: 'Confirmar' }))

  await vi.waitFor(() => {
    const calls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/team/u2/deactivate'))
    expect(calls).toHaveLength(2)
  })
})

it('al restablecer el 2FA muestra una sola vez la contraseña temporal y su caducidad', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: { id: 'u1', email: 'a@example.com', name: 'Ana', role: 'OWNER' } }),
    'GET /team': () => ({
      body: [
        { id: 'u1', email: 'a@example.com', name: 'Ana', role: 'OWNER', active: true },
        { id: 'u2', email: 'b@example.com', name: 'Luis', role: 'SUPPORT', active: true },
      ],
    }),
    'POST /team/u2/reset-2fa': () => ({ body: { user: { id: 'u2' }, temporaryPassword: 'Temp-Clave-9876' } }),
  })
  const user = userEvent.setup()
  renderApp('/equipo')

  const row = (await screen.findByText('Luis')).closest('tr') as HTMLElement
  await user.click(within(row).getByRole('button', { name: 'Restablecer 2FA' }))
  expect(await screen.findByText(/se genera una contraseña temporal nueva/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Restablecer 2FA', hidden: false }))

  expect(await screen.findByText('Temp-Clave-9876')).toBeInTheDocument()
  expect(screen.getByText(/caduca a las 72 horas/)).toBeInTheDocument()
})
