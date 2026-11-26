import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp } from '@/test/render-app'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('con next "totp" y contraseña temporal cambia primero la contraseña y luego pide el TOTP', async () => {
  mockApi({
    'POST /auth/login': () => ({ body: { next: 'totp', mustChangePassword: true } }),
    'POST /auth/password': () => ({ body: { ok: true } }),
  })
  const user = userEvent.setup()
  const { router } = renderApp('/login')

  await user.type(screen.getByLabelText('Correo electrónico'), 'a@example.com')
  await user.type(screen.getByLabelText('Contraseña'), 'temporal-123')
  await user.click(screen.getByRole('button', { name: 'Continuar' }))

  await user.type(await screen.findByLabelText('Contraseña temporal'), 'temporal-123')
  await user.type(screen.getByLabelText('Contraseña nueva'), 'una-clave-muy-larga')
  await user.type(screen.getByLabelText('Repite la contraseña nueva'), 'una-clave-muy-larga')
  await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))

  await waitFor(() => expect(router.state.location.pathname).toBe('/login/2fa'))
})

it('muestra un mensaje accionable con la espera cuando la cuenta está bloqueada', async () => {
  mockApi({
    'POST /auth/login': () => ({
      status: 423,
      body: { code: 'ACCOUNT_LOCKED', message: 'Cuenta bloqueada temporalmente por demasiados intentos.', retryAfter: 120 },
    }),
  })
  const user = userEvent.setup()
  renderApp('/login')
  await user.type(screen.getByLabelText('Correo electrónico'), 'a@example.com')
  await user.type(screen.getByLabelText('Contraseña'), 'x')
  await user.click(screen.getByRole('button', { name: 'Continuar' }))

  expect(await screen.findByText(/Vuelve a intentarlo en 2 min/)).toBeInTheDocument()
})
