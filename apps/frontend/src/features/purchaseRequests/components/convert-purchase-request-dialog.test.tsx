// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ConvertPurchaseRequestDialog } from '@/features/purchaseRequests/components/convert-purchase-request-dialog'
import type { PurchaseRequest } from '@/features/purchaseRequests/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const convert = vi.fn()
vi.mock('@/features/purchaseRequests/api/purchase-requests-api', () => ({
  convertPurchaseRequestRequest: (...args: unknown[]) => convert(...args),
}))
vi.mock('@/features/suppliers/api/suppliers-api', () => ({
  getSuppliersRequest: async () => [
    { id: 's1', name: 'Recambios Norte' },
    { id: 's2', name: 'Distribuciones Sur' },
  ],
}))

const request = {
  id: 'pr1',
  lines: [
    { id: 'l1', materialId: 'm1', description: 'Filtro', estimatedReference: 'F-1', quantity: '4', orderedQuantity: '1' },
    { id: 'l2', materialId: null, description: 'Pastillas', estimatedReference: null, quantity: '2', orderedQuantity: '0' },
    { id: 'l3', materialId: null, description: 'Ya pedida', estimatedReference: null, quantity: '2', orderedQuantity: '2' },
  ],
} as unknown as PurchaseRequest

function setup() {
  const onClose = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <ConvertPurchaseRequestDialog request={request} onClose={onClose} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { user, onClose, submit: () => user.click(screen.getByRole('button', { name: 'Crear pedido(s)' })) }
}

beforeEach(() => {
  convert.mockReset()
  convert.mockResolvedValue({ convertedLineIds: [] })
})

describe('ConvertPurchaseRequestDialog (T-0060)', () => {
  it('se puede convertir con «Sin proveedor»: supplierId ausente y solo las líneas pendientes', async () => {
    const { submit, onClose } = setup()
    await screen.findByLabelText('Proveedor de Filtro')
    expect(screen.queryByLabelText('Proveedor de Ya pedida')).toBeNull()
    await submit()
    await waitFor(() => expect(convert).toHaveBeenCalledTimes(1))
    const [id, payload] = convert.mock.calls[0] as [string, { lines: Array<Record<string, unknown>> }]
    expect(id).toBe('pr1')
    expect(payload.lines).toHaveLength(2)
    for (const line of payload.lines) expect('supplierId' in line && line.supplierId !== undefined).toBe(false)
    expect(payload.lines[0]).toMatchObject({ purchaseRequestLineId: 'l1', quantity: '3', nameSnapshot: 'Filtro' })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('con proveedor elegido en una línea, solo esa lleva supplierId', async () => {
    const { submit } = setup()
    const select = await screen.findByLabelText('Proveedor de Pastillas')
    await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(3))
    fireEvent.change(select, { target: { value: 's2' } })
    await submit()
    await waitFor(() => expect(convert).toHaveBeenCalled())
    const lines = (convert.mock.calls[0][1] as { lines: Array<Record<string, unknown>> }).lines
    expect(lines[0].supplierId).toBeUndefined()
    expect(lines[1].supplierId).toBe('s2')
  })

  it('un 400 con lines.1.supplierId acaba en el selector de esa línea', async () => {
    convert.mockRejectedValue(
      new ApiError('Proveedor inválido', 400, { statusCode: 400, errors: [{ field: 'lines.1.supplierId', message: 'Proveedor inválido' }] }),
    )
    const { submit } = setup()
    await screen.findByLabelText('Proveedor de Filtro')
    await submit()
    expect(await screen.findByText('Proveedor inválido')).toBeInTheDocument()
    expect(screen.getByLabelText('Proveedor de Pastillas')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Proveedor de Filtro')).not.toHaveAttribute('aria-invalid')
  })

  it('un campo desconocido va al banner', async () => {
    convert.mockRejectedValue(
      new ApiError('Cantidad inválida', 400, { statusCode: 400, errors: [{ field: 'lines.0.quantity', message: 'Cantidad inválida' }] }),
    )
    const { submit } = setup()
    await screen.findByLabelText('Proveedor de Filtro')
    await submit()
    expect(await screen.findByText('Cantidad inválida')).toBeInTheDocument()
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0)
  })
})
