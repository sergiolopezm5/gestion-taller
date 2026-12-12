// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginForm } from '@/features/auth/components/login-form'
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
  login.mockReset()
  localStorage.clear()
  sessionStorage.clear()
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
    expect(login).toHaveBeenCalledWith({ email: 'a@b.es', password: 'secreta' })
    expect(screen.queryByText(/sesión ha caducado/)).toBeNull()
    expect(email).not.toHaveAttribute('aria-invalid')
  })

  it('el email se recorta antes de enviarlo', async () => {
    login.mockResolvedValue(undefined)
    const { user, email, password } = setup()
    await user.type(email, '  a@b.es  ')
    await user.type(password, 'x')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: 'a@b.es', password: 'x' }))
  })

  it('límites en los campos: email 254 y contraseña 128', () => {
    const { email, password } = setup()
    expect(email).toHaveAttribute('maxLength', '254')
    expect(password).toHaveAttribute('maxLength', '128')
  })
})
