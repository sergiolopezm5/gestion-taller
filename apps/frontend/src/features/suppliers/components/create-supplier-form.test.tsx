// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CreateSupplierForm } from '@/features/suppliers/components/create-supplier-form'
import { ApiError } from '@/shared/api/http-client'

const createSupplierRequest = vi.fn()
vi.mock('@/features/suppliers/api/suppliers-api', () => ({
  createSupplierRequest: (...args: unknown[]) => createSupplierRequest(...args),
}))

function setup() {
  const onSuccess = vi.fn()
  const onErrorMessageChange = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <CreateSupplierForm onSuccess={onSuccess} onErrorMessageChange={onErrorMessageChange} />
    </QueryClientProvider>,
  )
  return {
    user,
    onSuccess,
    onErrorMessageChange,
    name: screen.getByLabelText(/^Nombre/),
    taxId: screen.getByLabelText(/^NIF/),
    email: screen.getByLabelText('Email'),
    website: screen.getByLabelText('Web'),
    submit: () => user.click(screen.getByRole('button', { name: 'Crear proveedor' })),
    fillRequired: async () => {
      await user.type(screen.getByLabelText(/^Nombre/), 'Recambios SL')
      await user.type(screen.getByLabelText(/^NIF/), 'B12345678')
    },
  }
}

beforeEach(() => {
  createSupplierRequest.mockReset()
})

describe('CreateSupplierForm', () => {
  it('nombre y NIF obligatorios: error al salir y foco en el nombre al enviar', async () => {
    const { user, name, taxId, submit } = setup()
    await user.click(taxId)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    await submit()
    await waitFor(() => expect(name).toHaveFocus())
    expect(createSupplierRequest).not.toHaveBeenCalled()
  })

  it('email mal escrito: «Email no válido» al salir', async () => {
    const { user, email } = setup()
    await user.type(email, 'nada')
    await user.tab()
    expect(await screen.findByText('Email no válido')).toBeInTheDocument()
  })

  it.each(['proveedor.es', 'https://proveedor.es', 'http://www.proveedor.es/catalogo'])(
    'web «%s» es válida (como @IsUrl del servidor)',
    async (url) => {
      createSupplierRequest.mockResolvedValue({ id: 's1' })
      const { user, website, fillRequired, submit, onSuccess } = setup()
      await fillRequired()
      await user.type(website, url)
      await submit()
      await waitFor(() => expect(onSuccess).toHaveBeenCalled())
      expect(createSupplierRequest.mock.calls[0][0]).toMatchObject({ website: url })
    },
  )

  it.each(['foo', 'proveedor', 'dos palabras.es'])('web «%s» se rechaza en su campo', async (url) => {
    const { user, website, fillRequired, submit } = setup()
    await fillRequired()
    await user.type(website, url)
    await user.tab()
    expect(await screen.findByText(/Web no válida/)).toBeInTheDocument()
    expect(website).toHaveAttribute('aria-invalid', 'true')
    await submit()
    expect(createSupplierRequest).not.toHaveBeenCalled()
  })

  it('los opcionales vacíos no se envían y los textos se recortan', async () => {
    createSupplierRequest.mockResolvedValue({ id: 's1' })
    const { user, submit, onSuccess } = setup()
    await user.type(screen.getByLabelText(/^Nombre/), '  Recambios SL  ')
    await user.type(screen.getByLabelText(/^NIF/), ' B1 ')
    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    const payload = createSupplierRequest.mock.calls[0][0]
    expect(payload).toMatchObject({ name: 'Recambios SL', taxId: 'B1' })
    expect(payload.email).toBeUndefined()
    expect(payload.website).toBeUndefined()
    expect(payload.notes).toBeUndefined()
  })

  it.each([
    ['NIF', 20],
    ['Teléfono', 50],
    ['Email', 254],
    ['Web', 300],
    ['Ciudad', 100],
    ['Código postal', 20],
    ['País', 60],
    ['Notas', 2000],
  ])('«%s»: maxLength %i en el campo', (label, max) => {
    setup()
    expect(screen.getByLabelText(new RegExp(`^${label}`))).toHaveAttribute('maxlength', String(max))
  })

  it('contador del NIF en el límite (20/20) y no deja escribir más', async () => {
    const { user, taxId } = setup()
    await user.click(taxId)
    await user.paste('9'.repeat(30))
    expect((taxId as HTMLInputElement).value).toHaveLength(20)
    expect(screen.getByText('20/20')).toBeInTheDocument()
  })

  it('400 con errors[] sobre taxId: bajo el NIF, foco ahí y banner vacío', async () => {
    createSupplierRequest.mockRejectedValue(
      new ApiError('NIF repetido', 400, { statusCode: 400, errors: [{ field: 'taxId', message: 'Ya existe un proveedor con ese NIF' }] }),
    )
    const { fillRequired, submit, taxId, onErrorMessageChange } = setup()
    await fillRequired()
    await submit()
    expect(await screen.findByText('Ya existe un proveedor con ese NIF')).toBeInTheDocument()
    await waitFor(() => expect(taxId).toHaveFocus())
    expect(onErrorMessageChange).toHaveBeenLastCalledWith(undefined)
  })

  it('un 500 va al banner y no marca ningún campo', async () => {
    createSupplierRequest.mockRejectedValue(new ApiError('Fallo del servidor', 500))
    const { fillRequired, submit, name, onErrorMessageChange } = setup()
    await fillRequired()
    await submit()
    await waitFor(() => expect(onErrorMessageChange).toHaveBeenLastCalledWith('Fallo del servidor'))
    expect(name).not.toHaveAttribute('aria-invalid', 'true')
  })
})
