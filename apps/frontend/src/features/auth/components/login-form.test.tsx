// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginForm } from '@/features/auth/components/login-form'
import { loginErrorMessage } from '@/features/auth/lib/login-error'
import { ApiError } from '@/shared/api/http-client'

const login = vi.fn()
vi.mock('@/features/auth/model/auth-store', () => ({ useAuth: () => ({ login }) }))

function setup() {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <LoginForm />
    </MemoryRouter>,
  )
  return { user, email: screen.getByLabelText('Correo electrónico'), password: screen.getByLabelText('Contraseña') }
}

beforeEach(() => {
  vi.unstubAllGlobals()
  login.mockReset()
  localStorage.clear()
  sessionStorage.clear()
})

describe('loginErrorMessage (T-0042)', () => {
  it('429 con segundos: minutos redondeados hacia arriba, en singular si es uno', () => {
    expect(loginErrorMessage(new ApiError('x', 429, { retryAfterSeconds: 60 }))).toBe(
      'Demasiados intentos. Prueba de nuevo en 1 minuto.',
    )
    expect(loginErrorMessage(new ApiError('x', 429, { retryAfterSeconds: 900 }))).toBe(
      'Demasiados intentos. Prueba de nuevo en 15 minutos.',
    )
  })

  it('429 sin segundos válidos: «en unos minutos»', () => {
    expect(loginErrorMessage(new ApiError('x', 429, 'texto'))).toBe('Demasiados intentos. Prueba de nuevo en unos minutos.')
    expect(loginErrorMessage(new ApiError('x', 429, { retryAfterSeconds: -3 }))).toBe(
      'Demasiados intentos. Prueba de nuevo en unos minutos.',
    )
  })

  it('401, otros estados y errores de red: el mensaje genérico, sin revelar si la cuenta existe', () => {
    const generic = 'No hemos podido iniciar sesión. Revisa tus datos e inténtalo de nuevo.'
    expect(loginErrorMessage(new ApiError('x', 401))).toBe(generic)
    expect(loginErrorMessage(new ApiError('x', 500))).toBe(generic)
    expect(loginErrorMessage(new TypeError('Failed to fetch'))).toBe(generic)
  })
})

describe('LoginForm (piloto T-0058)', () => {
  it('al salir del email vacío: error en su campo con aria-invalid', async () => {
    const { user, email } = setup()
    await user.click(email)
    await user.tab()
    expect(await screen.findByText('Indica tu correo electrónico')).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Contraseña')).not.toHaveAttribute('aria-invalid')
  })

  it('email mal escrito: «Email no válido» al salir', async () => {
    const { user, email } = setup()
    await user.type(email, 'sin-arroba')
    await user.tab()
    expect(await screen.findByText('Email no válido')).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
  })

  it('enviar vacío: ambos errores y el foco en el email (primer error); no llama a login', async () => {
    const { user, email } = setup()
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Indica tu contraseña')).toBeInTheDocument()
    expect(screen.getByText('Indica tu correo electrónico')).toBeInTheDocument()
    await waitFor(() => expect(email).toHaveFocus())
    expect(login).not.toHaveBeenCalled()
  })

  it('enviar con solo la contraseña vacía: el foco va a la contraseña', async () => {
    const { user, email, password } = setup()
    await user.type(email, 'a@b.es')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(password).toHaveFocus())
    expect(password).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 401 del login muestra el banner de siempre, no el aviso de sesión caducada', async () => {
    login.mockRejectedValue(new ApiError('Unauthorized', 401, { message: 'Unauthorized' }))
    const { user, email, password } = setup()
    await user.type(email, 'a@b.es')
    await user.type(password, 'secreta')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No hemos podido iniciar sesión. Revisa tus datos e inténtalo de nuevo.')
    expect(login).toHaveBeenCalledWith({ email: 'a@b.es', password: 'secreta', rememberMe: false, isApp: false })
    expect(screen.queryByText(/sesión ha caducado/)).toBeNull()
    expect(email).not.toHaveAttribute('aria-invalid')
  })

  it('un 429 del login (T-0042) muestra cuántos minutos esperar', async () => {
    login.mockRejectedValue(new ApiError('Demasiados intentos', 429, { statusCode: 429, retryAfterSeconds: 61 }))
    const { user, email, password } = setup()
    await user.type(email, 'a@b.es')
    await user.type(password, 'secreta')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Demasiados intentos. Prueba de nuevo en 2 minutos.')
    expect(alert).not.toHaveTextContent('Revisa tus datos')
  })

  it('el email se recorta antes de enviarlo', async () => {
    login.mockResolvedValue(undefined)
    const { user, email, password } = setup()
    await user.type(email, '  a@b.es  ')
    await user.type(password, 'x')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: 'a@b.es', password: 'x', rememberMe: false, isApp: false }))
  })

  it('límites en los campos: email 254 y contraseña 128', () => {
    const { email, password } = setup()
    expect(email).toHaveAttribute('maxLength', '254')
    expect(password).toHaveAttribute('maxLength', '128')
  })

  it('«Recordarme» viene desmarcada en el navegador y se envía marcada si el usuario la marca', async () => {
    login.mockResolvedValue(undefined)
    const { user, email, password } = setup()
    const checkbox = screen.getByRole('checkbox', { name: /Recordarme/ })
    expect(checkbox).not.toBeChecked()
    await user.type(email, 'a@b.es')
    await user.type(password, 'x')
    await user.click(checkbox)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({ email: 'a@b.es', password: 'x', rememberMe: true, isApp: false }),
    )
  })

  it('en modo app (PWA instalada) viene marcada y envía isApp', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(display-mode: standalone)' }))
    login.mockResolvedValue(undefined)
    const { user, email, password } = setup()
    expect(screen.getByRole('checkbox', { name: /Recordarme/ })).toBeChecked()
    await user.type(email, 'a@b.es')
    await user.type(password, 'x')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({ email: 'a@b.es', password: 'x', rememberMe: true, isApp: true }),
    )
    vi.unstubAllGlobals()
  })
})
