// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CreateCustomerForm } from '@/features/customers/components/create-customer-form'
import { ApiError } from '@/shared/api/http-client'

const createCustomerRequest = vi.fn()
const updateCustomerRequest = vi.fn()
vi.mock('@/features/customers/api/customers-api', () => ({
  createCustomerRequest: (...args: unknown[]) => createCustomerRequest(...args),
  updateCustomerRequest: (...args: unknown[]) => updateCustomerRequest(...args),
}))

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup(props: Partial<React.ComponentProps<typeof CreateCustomerForm>> = {}) {
  const onErrorMessageChange = vi.fn()
  const onSuccess = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <CreateCustomerForm onErrorMessageChange={onErrorMessageChange} onSuccess={onSuccess} {...props} />
    </QueryClientProvider>,
  )
  return {
    user,
    onErrorMessageChange,
    onSuccess,
    name: screen.getByLabelText(/Nombre \/ Razón social/),
    email: screen.getByLabelText('Email'),
    submit: () => user.click(screen.getByRole('button', { name: 'Crear cliente' })),
  }
}

beforeEach(() => {
  createCustomerRequest.mockReset()
  updateCustomerRequest.mockReset()
})

describe('CreateCustomerForm (piloto T-0058)', () => {
  it('salir del nombre vacío: «Obligatorio» en su campo', async () => {
    const { user, name } = setup()
    await user.click(name)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
  })

  it('email mal escrito: «Email no válido» al salir; email vacío es válido', async () => {
    const { user, email } = setup()
    await user.type(email, 'nada')
    await user.tab()
    expect(await screen.findByText('Email no válido')).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    await user.clear(email)
    await waitFor(() => expect(email).not.toHaveAttribute('aria-invalid'))
  })

  it('enviar con varios errores: foco en el primero del DOM (nombre, antes que el email) y no se envía', async () => {
    const { user, name, email, submit } = setup()
    await user.type(email, 'nada')
    await submit()
    await waitFor(() => expect(name).toHaveFocus())
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(createCustomerRequest).not.toHaveBeenCalled()
  })

  it('con solo el email mal, el foco va al email', async () => {
    const { user, name, email, submit } = setup()
    await user.type(name, 'Ana')
    await user.type(email, 'nada')
    await submit()
    await waitFor(() => expect(email).toHaveFocus())
  })

  it('contador y maxLength en el límite: nombre 200, notas 2000', async () => {
    const { user, name } = setup()
    expect(name).toHaveAttribute('maxLength', '200')
    expect(screen.getByText('0/200')).toBeInTheDocument()
    await user.click(name)
    await user.paste('a'.repeat(250))
    expect((name as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
    expect(screen.getByLabelText('Observaciones')).toHaveAttribute('maxLength', '2000')
    expect(screen.getByText('0/2000')).toBeInTheDocument()
  })

  it('envía el cuerpo sin textos vacíos y avisa del éxito', async () => {
    const created = { id: 'c1', name: 'Ana' }
    createCustomerRequest.mockResolvedValue(created)
    const { user, name, onSuccess, onErrorMessageChange, submit } = setup()
    await user.type(name, '  Ana  ')
    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(created))
    expect(createCustomerRequest.mock.calls[0][0]).toMatchObject({ name: 'Ana', customerType: 'INDIVIDUAL', country: 'España' })
    expect(createCustomerRequest.mock.calls[0][0].email).toBeUndefined()
    expect(onErrorMessageChange).toHaveBeenLastCalledWith(undefined)
  })

  it('un 400 con errors[{field:"email"}]: error bajo el email, banner vacío y foco en el email', async () => {
    createCustomerRequest.mockRejectedValue(badRequest([{ field: 'email', message: 'Email no válido' }]))
    const { user, name, email, onErrorMessageChange, submit } = setup()
    await user.type(name, 'Ana')
    await submit()
    await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getByText('Email no válido')).toBeInTheDocument()
    expect(onErrorMessageChange).toHaveBeenLastCalledWith(undefined)
    await waitFor(() => expect(email).toHaveFocus())
  })

  it('un 400 con un campo desconocido: el mensaje va al banner', async () => {
    createCustomerRequest.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { user, name, onErrorMessageChange, submit } = setup()
    await user.type(name, 'Ana')
    await submit()
    await waitFor(() => expect(onErrorMessageChange).toHaveBeenLastCalledWith('No permitido'))
    expect(name).not.toHaveAttribute('aria-invalid')
  })

  it('un fallo sin errors[] (500) va al banner', async () => {
    createCustomerRequest.mockRejectedValue(new ApiError('Error interno', 500))
    const { user, name, onErrorMessageChange, submit } = setup()
    await user.type(name, 'Ana')
    await submit()
    await waitFor(() => expect(onErrorMessageChange).toHaveBeenLastCalledWith('Error interno'))
  })

  it('al reenviar tras un error del servidor, el banner se limpia', async () => {
    createCustomerRequest.mockRejectedValueOnce(new ApiError('Error interno', 500)).mockResolvedValueOnce({ id: 'c1' })
    const { user, name, onErrorMessageChange, onSuccess, submit } = setup()
    await user.type(name, 'Ana')
    await submit()
    await waitFor(() => expect(onErrorMessageChange).toHaveBeenLastCalledWith('Error interno'))
    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(onErrorMessageChange).toHaveBeenLastCalledWith(undefined)
  })

  it('un error del servidor en el email se quita al corregirlo', async () => {
    createCustomerRequest.mockRejectedValue(badRequest([{ field: 'email', message: 'Ya existe un cliente con ese email' }]))
    const { user, name, email, submit } = setup()
    await user.type(name, 'Ana')
    await user.type(email, 'a@b.es')
    await submit()
    expect(await screen.findByText('Ya existe un cliente con ese email')).toBeInTheDocument()
    await user.type(email, 'x')
    await waitFor(() => expect(screen.queryByText('Ya existe un cliente con ese email')).toBeNull())
  })
})
