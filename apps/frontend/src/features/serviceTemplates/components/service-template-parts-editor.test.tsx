// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ServiceTemplatePartsEditor } from '@/features/serviceTemplates/components/service-template-parts-editor'
import { ApiError } from '@/shared/api/http-client'

vi.mock('@/features/inventory/api/inventory-api', () => ({
  getInventorySearchRequest: vi.fn(async () => [
    { inventoryItemId: 'inv1', name: 'Filtro de aceite', sku: 'FIL-001', unit: 'ud' },
  ]),
}))

function setup(onCreate: (payload: unknown) => Promise<unknown> = async () => ({})) {
  const create = vi.fn(onCreate)
  const onError = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ServiceTemplatePartsEditor
        parts={[]}
        onCreate={create}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
        onError={onError}
        onDirtyChange={vi.fn()}
      />
    </QueryClientProvider>,
  )
  return { user, create, onError, add: () => user.click(screen.getByRole('button', { name: 'Añadir material' })) }
}

describe('ServiceTemplatePartsEditor · borrador de material', () => {
  it('modo inventario sin elegir artículo: «Elige un artículo del inventario», foco y sin petición', async () => {
    const { add, create } = setup()
    await add()
    expect(await screen.findByText('Elige un artículo del inventario')).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it('al elegir un artículo del inventario rellena nombre, referencia y unidad y se envía con su id', async () => {
    const { user, add, create } = setup()
    await user.type(screen.getByLabelText('Buscar inventario'), 'filtro')
    await user.click(await screen.findByRole('button', { name: /Filtro de aceite/ }))
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Filtro de aceite')
    expect(screen.getByLabelText('Referencia')).toHaveValue('FIL-001')
    await add()
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    expect(create.mock.calls[0][0]).toMatchObject({
      isPlaceholder: false,
      inventoryItemId: 'inv1',
      nameSnapshot: 'Filtro de aceite',
      quantity: '1',
      placeholderLabel: null,
    })
  })

  it('cambiar a placeholder quita el error de inventario y exige la etiqueta', async () => {
    const { user, add, create } = setup()
    await add()
    await screen.findByText('Elige un artículo del inventario')
    await user.click(screen.getByRole('button', { name: 'Placeholder' }))
    expect(screen.queryByText('Elige un artículo del inventario')).toBeNull()
    await add()
    expect((await screen.findAllByText('Obligatorio')).length).toBeGreaterThan(0)
    expect(screen.getByLabelText(/Etiqueta placeholder/)).toHaveAttribute('aria-invalid', 'true')
    expect(create).not.toHaveBeenCalled()
  })

  it('placeholder válido: etiqueta recortada, sin id de inventario y el formulario se vacía', async () => {
    const { user, add, create } = setup()
    await user.click(screen.getByRole('button', { name: 'Placeholder' }))
    await user.type(screen.getByLabelText(/Etiqueta placeholder/), 'Aceite 5W30')
    await add()
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    expect(create.mock.calls[0][0]).toMatchObject({
      isPlaceholder: true,
      inventoryItemId: null,
      placeholderLabel: 'Aceite 5W30',
      nameSnapshot: 'Aceite 5W30',
    })
    await waitFor(() => expect(screen.getByLabelText(/^Nombre/)).toHaveValue(''))
    expect(screen.getByLabelText('Buscar inventario')).toBeInTheDocument()
  })

  it('el nombre sigue a la etiqueta mientras se escribe (no se queda en la primera letra) y deja de seguirla si se edita a mano', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Placeholder' }))
    const label = screen.getByLabelText(/Etiqueta placeholder/)
    await user.type(label, 'Aceite')
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Aceite')
    await user.type(screen.getByLabelText(/^Nombre/), ' sintético')
    await user.type(label, ' 5W30')
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Aceite sintético')
  })

  it('cantidad 0 en el borrador: error en la cantidad', async () => {
    const { user, add, create } = setup()
    await user.click(screen.getByRole('button', { name: 'Placeholder' }))
    await user.type(screen.getByLabelText(/Etiqueta placeholder/), 'Aceite')
    const quantity = screen.getByLabelText('Cantidad')
    await user.clear(quantity)
    await user.type(quantity, '0')
    await add()
    expect(await screen.findByText('Indica una cantidad mayor que 0')).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it('400 con errors[] sobre unitPriceSnapshot va al precio; un 500 va a onError', async () => {
    const fail = vi.fn()
    fail.mockRejectedValueOnce(
      new ApiError('Precio', 400, { statusCode: 400, errors: [{ field: 'unitPriceSnapshot', message: 'Precio no válido' }] }),
    )
    fail.mockRejectedValueOnce(new ApiError('Fallo del servidor', 500))
    const { user, add, onError } = setup(fail)
    await user.click(screen.getByRole('button', { name: 'Placeholder' }))
    await user.type(screen.getByLabelText(/Etiqueta placeholder/), 'Aceite')
    await add()
    expect(await screen.findByText('Precio no válido')).toBeInTheDocument()
    expect(onError).not.toHaveBeenCalled()
    await add()
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Fallo del servidor'))
  })

  it('límites: etiqueta de placeholder y nombre llevan maxLength', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Placeholder' }))
    expect(screen.getByLabelText(/Etiqueta placeholder/)).toHaveAttribute('maxlength')
    expect(screen.getByLabelText(/^Nombre/)).toHaveAttribute('maxlength', '200')
  })
})
