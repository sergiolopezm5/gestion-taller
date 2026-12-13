// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PurchaseOrderEditorDialog } from '@/features/purchaseOrders/components/purchase-order-editor-dialog'
import type { PurchaseOrder } from '@/features/purchaseOrders/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const createOrder = vi.fn()
const updateOrder = vi.fn()
vi.mock('@/features/purchaseOrders/api/purchase-orders-api', () => ({
  createPurchaseOrderRequest: (...args: unknown[]) => createOrder(...args),
  updatePurchaseOrderRequest: (...args: unknown[]) => updateOrder(...args),
}))
vi.mock('@/features/suppliers/api/suppliers-api', () => ({
  getSuppliersRequest: async () => [{ id: 's1', name: 'Recambios Norte' }],
}))
vi.mock('@/features/inventory/api/inventory-api', () => ({
  getInventorySearchRequest: async () => [],
  getInventoryRequest: async () => [],
}))

const line = (id: string, name: string) => ({
  id,
  materialId: null,
  quantity: '2',
  unitCost: '10',
  supplierDiscountPercent: null,
  supplierTaxPercent: '21',
  supplierReferenceSnapshot: null,
  estimatedReferenceSnapshot: 'R-' + id,
  nameSnapshot: name,
})
const existing = {
  id: 'po1',
  supplierId: 's1',
  internalNumber: 'PC-1',
  supplierOrderNumber: null,
  status: 'DRAFT',
  notes: null,
  orderedAt: '2026-12-01T00:00:00.000Z',
  lines: [line('a', 'Filtro'), line('b', 'Pastillas')],
} as unknown as PurchaseOrder

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

/** Cajas de texto de la fila `n` (0 = primera): ref, material, ref. proveedor, cantidad, precio, dto, IVA. */
const rowBoxes = (n: number) => within(document.querySelectorAll('tbody tr')[n] as HTMLElement).getAllByRole('textbox')

function setup(order: PurchaseOrder | null = existing) {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <PurchaseOrderEditorDialog open canWrite order={order} onOpenChange={vi.fn()} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { user, submit: () => user.click(screen.getByRole('button', { name: order ? 'Guardar cambios' : 'Crear pedido' })) }
}

const failWith = (error: unknown) =>
  updateOrder.mockImplementation(async () => {
    throw error
  })

beforeEach(() => {
  createOrder.mockReset()
  updateOrder.mockReset()
  createOrder.mockResolvedValue({ id: 'po2' })
  updateOrder.mockResolvedValue({ id: 'po1' })
})

describe('PurchaseOrderEditorDialog (T-0060)', () => {
  it('contadores y maxLength: nº pedido 60, notas 2000, referencia 60, material 200', async () => {
    setup()
    expect(screen.getByLabelText('Nº pedido proveedor')).toHaveAttribute('maxLength', '60')
    expect(screen.getByLabelText('Notas')).toHaveAttribute('maxLength', '2000')
    const boxes = rowBoxes(0)
    expect(boxes[0]).toHaveAttribute('maxLength', '60')
    expect(boxes[1]).toHaveAttribute('maxLength', '200')
    expect(boxes[2]).toHaveAttribute('maxLength', '60')
  })

  it('nombre de línea vacío: error al salir del campo, solo en su fila', async () => {
    const { user } = setup()
    await user.clear(rowBoxes(1)[1])
    await user.tab()
    await waitFor(() => expect(rowBoxes(1)[1]).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getByText('Obligatorio')).toBeInTheDocument()
    expect(rowBoxes(0)[1]).not.toHaveAttribute('aria-invalid')
  })

  it('precio «abc»: se rechaza bajo el campo al salir y al enviar, con foco en esa celda', async () => {
    const { user, submit } = setup()
    const cost = rowBoxes(1)[4]
    await user.clear(cost)
    await user.type(cost, 'abc')
    await user.tab()
    await waitFor(() => expect(cost).toHaveAttribute('aria-invalid', 'true'))
    await submit()
    await waitFor(() => expect(rowBoxes(1)[4]).toHaveFocus())
    expect(updateOrder).not.toHaveBeenCalled()
  })

  it('con dos filas mal, el foco va a la primera del DOM', async () => {
    const { user, submit } = setup()
    await user.clear(rowBoxes(1)[1])
    await user.clear(rowBoxes(0)[1])
    await submit()
    await waitFor(() => expect(rowBoxes(0)[1]).toHaveFocus())
    expect(rowBoxes(1)[1]).toHaveAttribute('aria-invalid', 'true')
  })

  it('CONFIRMED sin proveedor: error en el proveedor y no se envía', async () => {
    const { submit } = setup({ ...existing, supplierId: null, status: 'DRAFT' } as unknown as PurchaseOrder)
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'CONFIRMED' } })
    await submit()
    expect(await screen.findByText('Selecciona un proveedor para confirmar el pedido')).toBeInTheDocument()
    expect(screen.getByLabelText(/Proveedor/)).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(screen.getByLabelText(/Proveedor/)).toHaveFocus())
    expect(updateOrder).not.toHaveBeenCalled()
  })

  it('en update sin tocar las líneas, no se envían', async () => {
    const { user, submit } = setup()
    await user.type(screen.getByLabelText('Nº pedido proveedor'), 'X-9')
    await submit()
    await waitFor(() => expect(updateOrder).toHaveBeenCalledTimes(1))
    const payload = updateOrder.mock.calls[0][1] as Record<string, unknown>
    expect(payload.lines).toBeUndefined()
    expect(payload.supplierOrderNumber).toBe('X-9')
  })

  it('en update tocando una línea, sí se envían todas', async () => {
    const { user, submit } = setup()
    await user.type(rowBoxes(0)[2], 'PR-7')
    await submit()
    await waitFor(() => expect(updateOrder).toHaveBeenCalledTimes(1))
    const payload = updateOrder.mock.calls[0][1] as { lines: Array<Record<string, unknown>> }
    expect(payload.lines).toHaveLength(2)
    expect(payload.lines[0].supplierReferenceSnapshot).toBe('PR-7')
  })

  it('un 400 con lines.1.nameSnapshot llega a la fila 2 y no a la 1', async () => {
    failWith(badRequest([{ field: 'lines.1.nameSnapshot', message: 'El material es demasiado largo' }]))
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('El material es demasiado largo')).toBeInTheDocument()
    expect(rowBoxes(1)[1]).toHaveAttribute('aria-invalid', 'true')
    expect(rowBoxes(0)[1]).not.toHaveAttribute('aria-invalid')
    await waitFor(() => expect(rowBoxes(1)[1]).toHaveFocus())
  })

  it('un 400 con lines.0.supplierReferenceSnapshot llega a su celda', async () => {
    failWith(badRequest([{ field: 'lines.0.supplierReferenceSnapshot', message: 'Referencia demasiado larga' }]))
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('Referencia demasiado larga')).toBeInTheDocument()
    expect(rowBoxes(0)[2]).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 400 con supplierOrderNumber acaba en su campo', async () => {
    failWith(badRequest([{ field: 'supplierOrderNumber', message: 'Número demasiado largo' }]))
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('Número demasiado largo')).toBeInTheDocument()
    expect(screen.getByLabelText('Nº pedido proveedor')).toHaveAttribute('aria-invalid', 'true')
  })

  it('un campo desconocido (lines.0.materialName) cae en el banner', async () => {
    failWith(badRequest([{ field: 'lines.0.materialName', message: 'Nombre de material inválido' }]))
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('Nombre de material inválido')).toBeInTheDocument()
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0)
  })
})
