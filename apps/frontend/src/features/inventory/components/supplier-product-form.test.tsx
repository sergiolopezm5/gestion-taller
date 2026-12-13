// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SupplierProductForm } from '@/features/inventory/components/supplier-product-form'
import type { Supplier } from '@/features/suppliers/model/types'
import { ApiError } from '@/shared/api/http-client'

const createSupplierProductRequest = vi.fn()
const updateSupplierProductRequest = vi.fn()
vi.mock('@/features/inventory/api/inventory-api', () => ({
  createSupplierProductRequest: (...args: unknown[]) => createSupplierProductRequest(...args),
  updateSupplierProductRequest: (...args: unknown[]) => updateSupplierProductRequest(...args),
}))

const suppliers = [{ id: 'sup1', name: 'Recambios SL' }] as unknown as Supplier[]

function setup() {
  const onDone = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <SupplierProductForm materialId="m1" editing={null} suppliers={suppliers} onDone={onDone} />
    </QueryClientProvider>,
  )
  return {
    user,
    onDone,
    supplier: screen.getByLabelText(/^Proveedor/),
    cost: screen.getByLabelText('Último coste'),
    discount: screen.getByLabelText('Descuento %'),
    reference: screen.getByLabelText('Referencia proveedor'),
    submit: () => user.click(screen.getByRole('button', { name: 'Agregar proveedor' })),
  }
}

beforeEach(() => {
  createSupplierProductRequest.mockReset()
  updateSupplierProductRequest.mockReset()
})

describe('SupplierProductForm', () => {
  it('sin proveedor: «Selecciona un proveedor», foco ahí y sin petición', async () => {
    const { submit, supplier } = setup()
    await submit()
    expect(await screen.findByText('Selecciona un proveedor')).toBeInTheDocument()
    await waitFor(() => expect(supplier).toHaveFocus())
    expect(createSupplierProductRequest).not.toHaveBeenCalled()
  })

  it('coste negativo y descuento > 100 se rechazan en su campo; el foco va al primero', async () => {
    const { user, supplier, cost, discount, submit } = setup()
    await user.selectOptions(supplier, 'sup1')
    await user.type(cost, '-1')
    await user.type(discount, '101')
    await submit()
    expect(await screen.findByText('Mínimo 0')).toBeInTheDocument()
    expect(screen.getByText('Máximo 100')).toBeInTheDocument()
    await waitFor(() => expect(cost).toHaveFocus())
    expect(createSupplierProductRequest).not.toHaveBeenCalled()
  })

  it('envía el coste decimal como texto, omite lo vacío y marca preferido', async () => {
    createSupplierProductRequest.mockResolvedValue({})
    const { user, supplier, cost, submit, onDone } = setup()
    await user.selectOptions(supplier, 'sup1')
    await user.type(cost, '12.35')
    await user.click(screen.getByRole('switch'))
    await submit()
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(createSupplierProductRequest).toHaveBeenCalledWith('m1', {
      supplierId: 'sup1',
      supplierReference: undefined,
      lastCost: '12.35',
      lastDiscountPercent: undefined,
      preferred: true,
    })
  })

  it('referencia: maxLength 60 y contador en el límite', async () => {
    const { user, reference } = setup()
    expect(reference).toHaveAttribute('maxlength', '60')
    await user.click(reference)
    await user.paste('r'.repeat(70))
    expect((reference as HTMLInputElement).value).toHaveLength(60)
    expect(screen.getByText('60/60')).toBeInTheDocument()
  })

  it('400 con errors[] sobre lastCost: bajo el coste; un 500, en el aviso', async () => {
    createSupplierProductRequest.mockRejectedValueOnce(
      new ApiError('Coste', 400, { statusCode: 400, errors: [{ field: 'lastCost', message: 'Coste demasiado alto' }] }),
    )
    const { user, supplier, cost, submit } = setup()
    await user.selectOptions(supplier, 'sup1')
    await submit()
    expect(await screen.findByText('Coste demasiado alto')).toBeInTheDocument()
    expect(cost).toHaveAttribute('aria-invalid', 'true')

    createSupplierProductRequest.mockRejectedValueOnce(new ApiError('Fallo del servidor', 500))
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo del servidor')
  })
})
