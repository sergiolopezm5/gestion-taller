// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdjustStockForm } from '@/features/inventory/components/adjust-stock-form'
import type { InventoryItem } from '@/features/inventory/model/types'
import { ApiError } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'

const adjustInventoryRequest = vi.fn()
vi.mock('@/features/inventory/api/inventory-api', () => ({
  adjustInventoryRequest: (...args: unknown[]) => adjustInventoryRequest(...args),
}))

function item(extra: Record<string, unknown> = {}) {
  return {
    materialId: 'm1',
    quantity: '10',
    onHand: '10',
    material: { name: 'Filtro', sku: 'F-1', unit: 'ud' },
    ...extra,
  } as unknown as InventoryItem
}

function setup(inventoryItem = item()) {
  const onSuccess = vi.fn()
  const onErrorMessageChange = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  render(
    <QueryClientProvider client={client}>
      <AdjustStockForm item={inventoryItem} onSuccess={onSuccess} onErrorMessageChange={onErrorMessageChange} />
    </QueryClientProvider>,
  )
  const total = screen.getByLabelText(/Nuevo total/)
  return {
    user,
    total,
    invalidate,
    onSuccess,
    onErrorMessageChange,
    submit: () => user.click(screen.getByRole('button', { name: 'Aplicar ajuste' })),
    type: async (value: string) => {
      await user.clear(total)
      if (value) await user.type(total, value)
    },
  }
}

beforeEach(() => {
  adjustInventoryRequest.mockReset()
})

describe('AdjustStockForm (D-384)', () => {
  it('total igual al actual: «Sin cambios» y no se envía', async () => {
    const { submit, total } = setup()
    await submit()
    expect(await screen.findByText(/Sin cambios/)).toBeInTheDocument()
    expect(total).toHaveAttribute('aria-invalid', 'true')
    expect(adjustInventoryRequest).not.toHaveBeenCalled()
  })

  it('total negativo: error en su campo y no se envía', async () => {
    const { submit, type } = setup()
    await type('-3')
    await submit()
    expect(await screen.findByText('Mínimo 0')).toBeInTheDocument()
    expect(adjustInventoryRequest).not.toHaveBeenCalled()
  })

  it('total vacío (lo que queda al escribir «abc» en un input numérico): «Indica el total nuevo»', async () => {
    const { submit, type } = setup()
    await type('abc')
    await submit()
    expect(await screen.findByText('Indica el total nuevo')).toBeInTheDocument()
    expect(adjustInventoryRequest).not.toHaveBeenCalled()
  })

  it('envía delta = total − actual, redondeado (10 → 12.3 son 2.3, no 2.3000000000000007)', async () => {
    adjustInventoryRequest.mockResolvedValue({})
    const { submit, type, onSuccess } = setup()
    await type('12.3')
    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(adjustInventoryRequest).toHaveBeenCalledWith('m1', { delta: 2.3, note: undefined })
  })

  it('bajar el stock da delta negativo y la nota se recorta', async () => {
    adjustInventoryRequest.mockResolvedValue({})
    const { submit, type, user } = setup()
    await type('4')
    await user.type(screen.getByLabelText(/Nota/), '  merma  ')
    await submit()
    await waitFor(() => expect(adjustInventoryRequest).toHaveBeenCalled())
    expect(adjustInventoryRequest).toHaveBeenCalledWith('m1', { delta: -6, note: 'merma' })
  })

  it('el actual sale de onHand y, si no hay, de quantity', async () => {
    adjustInventoryRequest.mockResolvedValue({})
    const { submit, type } = setup(item({ onHand: null, quantity: '5' }))
    await type('8')
    await submit()
    await waitFor(() => expect(adjustInventoryRequest).toHaveBeenCalled())
    expect(adjustInventoryRequest).toHaveBeenCalledWith('m1', { delta: 3, note: undefined })
  })

  it('al guardar invalida inventory e inventoryLowStock', async () => {
    adjustInventoryRequest.mockResolvedValue({})
    const { submit, type, invalidate, onSuccess } = setup()
    await type('11')
    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown }).queryKey)
    expect(keys).toContainEqual(queryKeys.inventory)
    expect(keys).toContainEqual(queryKeys.inventoryLowStock)
  })

  it('400 con errors[] sobre `delta`: sale en el campo del total, no en el banner', async () => {
    const error = new ApiError('delta inválido', 400, {
      statusCode: 400,
      errors: [{ field: 'delta', message: 'Delta inválido' }],
    })
    adjustInventoryRequest.mockImplementation(() => Promise.reject(error))
    const { submit, type, total, onErrorMessageChange } = setup()
    await type('11')
    await submit()
    expect(await screen.findByText('Delta inválido')).toBeInTheDocument()
    expect(total).toHaveAttribute('aria-invalid', 'true')
    expect(onErrorMessageChange).not.toHaveBeenCalledWith(expect.any(String))
  })

  it('otro error (500): va al banner del modal, no al campo', async () => {
    adjustInventoryRequest.mockImplementation(() => Promise.reject(new ApiError('Fallo del servidor', 500)))
    const { submit, type, total, onErrorMessageChange } = setup()
    await type('11')
    await submit()
    await waitFor(() => expect(onErrorMessageChange).toHaveBeenCalledWith(expect.stringMatching(/\S/)))
    expect(total).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('doble clic rápido: una sola petición', async () => {
    let resolve!: (value: unknown) => void
    adjustInventoryRequest.mockReturnValue(new Promise((r) => (resolve = r)))
    const { type, user } = setup()
    await type('11')
    await user.click(screen.getByRole('button', { name: 'Aplicar ajuste' }))
    const busy = await screen.findByRole('button', { name: 'Guardando...' })
    expect(busy).toBeDisabled()
    await user.click(busy)
    await user.type(screen.getByLabelText(/Nuevo total/), '{Enter}')
    resolve({})
    await waitFor(() => expect(adjustInventoryRequest).toHaveBeenCalledTimes(1))
  })

  it('contador de la nota en el límite (2000)', async () => {
    const { user } = setup()
    const note = screen.getByLabelText(/Nota/)
    expect(note).toHaveAttribute('maxlength', '2000')
    await user.click(note)
    await user.paste('x'.repeat(2000))
    expect(screen.getByText('2000/2000')).toBeInTheDocument()
  })
})
