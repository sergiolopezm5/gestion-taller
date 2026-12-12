// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GoodsReceiptEditorDialog } from '@/features/goodsReceipts/components/goods-receipt-editor-dialog'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const createReceipt = vi.fn()
const updateReceipt = vi.fn()
vi.mock('@/features/goodsReceipts/api/goods-receipts-api', () => ({
  createGoodsReceiptRequest: (...args: unknown[]) => createReceipt(...args),
  updateGoodsReceiptRequest: (...args: unknown[]) => updateReceipt(...args),
  getGoodsReceiptRequest: async () => existing,
}))
vi.mock('@/features/purchaseOrders/api/purchase-orders-api', () => ({
  getPurchaseOrdersRequest: async () => [order],
}))
vi.mock('@/features/suppliers/api/suppliers-api', () => ({
  getSuppliersRequest: async () => [{ id: 's1', name: 'Recambios Norte' }],
}))
vi.mock('@/features/inventory/api/inventory-api', () => ({
  getInventorySearchRequest: async () => [],
  getInventoryRequest: async () => [],
}))

const order = {
  id: 'po1',
  supplierId: 's1',
  internalNumber: 'PC-1',
  status: 'CONFIRMED',
  lines: [
    { id: 'pl1', materialId: 'm1', quantity: '5', receivedQuantity: '2', unitCost: '10', supplierTaxPercent: '21', supplierDiscountPercent: null, supplierReferenceSnapshot: null, estimatedReferenceSnapshot: 'F-1', nameSnapshot: 'Filtro' },
    { id: 'pl2', materialId: null, quantity: '1', receivedQuantity: '0', unitCost: '4', supplierTaxPercent: null, supplierDiscountPercent: null, supplierReferenceSnapshot: null, estimatedReferenceSnapshot: null, nameSnapshot: 'Pastillas' },
  ],
}

const rl = (id: string, name: string) => ({
  id,
  materialId: null,
  quantity: '2',
  unitCost: '10',
  supplierDiscountPercent: null,
  supplierTaxPercent: '21',
  supplierReferenceSnapshot: null,
  oemReferenceSnapshot: null,
  nameSnapshot: name,
})
const existing = {
  id: 'gr1',
  supplierId: 's1',
  purchaseOrderId: null,
  internalNumber: 'AL-1',
  supplierDeliveryNoteNumber: 'ALB-1',
  receiptNumber: null,
  receivedAt: '2026-12-01T00:00:00.000Z',
  lines: [rl('a', 'Filtro'), rl('b', 'Pastillas')],
} as unknown as GoodsReceipt

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

/** Cajas de texto de la fila `n`: ref, material, ref. proveedor, cantidad, precio, dto, IVA. */
const rowBoxes = (n: number) => within(document.querySelectorAll('tbody tr')[n] as HTMLElement).getAllByRole('textbox')

function setup(opts: { receipt?: GoodsReceipt | null; initialPurchaseOrderId?: string } = {}) {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const receipt = opts.receipt ?? null
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <GoodsReceiptEditorDialog
          open
          canWrite
          receipt={receipt}
          initialPurchaseOrderId={opts.initialPurchaseOrderId}
          onOpenChange={vi.fn()}
        />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { user, submit: async () => user.click(await screen.findByRole('button', { name: receipt ? 'Guardar cambios' : 'Registrar recepción' })) }
}

beforeEach(() => {
  createReceipt.mockReset()
  updateReceipt.mockReset()
  createReceipt.mockResolvedValue({ id: 'gr2' })
  updateReceipt.mockResolvedValue({ id: 'gr1' })
})

describe('GoodsReceiptEditorDialog (T-0060)', () => {
  it('maxLength: nº albarán 60, referencia 60, material 200', async () => {
    setup()
    expect(screen.getByLabelText('Nº albarán proveedor')).toHaveAttribute('maxLength', '60')
    expect(screen.getByText('0/60')).toBeInTheDocument()
    const boxes = rowBoxes(0)
    expect(boxes[0]).toHaveAttribute('maxLength', '60')
    expect(boxes[1]).toHaveAttribute('maxLength', '200')
    expect(boxes[2]).toHaveAttribute('maxLength', '60')
  })

  it('sin proveedor ni pedido: error en el proveedor, foco ahí y no se envía', async () => {
    const { user, submit } = setup()
    await user.type(rowBoxes(0)[1], 'Filtro')
    await user.type(rowBoxes(0)[4], '10')
    await submit()
    expect(await screen.findByText('Selecciona un proveedor o un pedido')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Proveedor')).toHaveFocus())
    expect(createReceipt).not.toHaveBeenCalled()
  })

  it('precio vacío y nombre vacío: Obligatorio en su celda y foco en la primera con error', async () => {
    const { user, submit } = setup()
    await screen.findByRole('option', { name: 'Recambios Norte' })
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 's1' } })
    await user.click(rowBoxes(0)[4])
    await user.tab()
    await waitFor(() => expect(rowBoxes(0)[4]).toHaveAttribute('aria-invalid', 'true'))
    await submit()
    await waitFor(() => expect(rowBoxes(0)[1]).toHaveFocus())
    expect(createReceipt).not.toHaveBeenCalled()
  })

  it('cantidad «abc» y 0 se rechazan bajo la celda', async () => {
    const { user } = setup()
    const qty = rowBoxes(0)[3]
    await user.clear(qty)
    await user.type(qty, 'abc')
    await user.tab()
    await waitFor(() => expect(rowBoxes(0)[3]).toHaveAttribute('aria-invalid', 'true'))
    await user.clear(rowBoxes(0)[3])
    await user.type(rowBoxes(0)[3], '0')
    await user.tab()
    expect(await screen.findByText('Debe ser mayor que 0')).toBeInTheDocument()
  })

  it('abrir con un pedido: rellena proveedor y líneas con lo pendiente y se envía tal cual', async () => {
    const { submit } = setup({ initialPurchaseOrderId: 'po1' })
    await waitFor(() => expect(rowBoxes(0)[1]).toHaveValue('Filtro'))
    expect(rowBoxes(0)[3]).toHaveValue('3')
    expect(rowBoxes(1)[3]).toHaveValue('1')
    await submit()
    await waitFor(() => expect(createReceipt).toHaveBeenCalledTimes(1))
    const payload = createReceipt.mock.calls[0][0] as { supplierId?: string; purchaseOrderId?: string; lines: Array<Record<string, unknown>> }
    expect(payload.purchaseOrderId).toBe('po1')
    expect(payload.supplierId).toBe('s1')
    expect(payload.lines[0]).toMatchObject({ purchaseOrderLineId: 'pl1', materialId: 'm1', quantity: '3', unitCost: '10', isUnexpected: false })
  })

  it('edición sin cambios: no se llama al servidor', async () => {
    const { submit } = setup({ receipt: existing })
    await waitFor(() => expect(rowBoxes(0)[1]).toHaveValue('Filtro'))
    await submit()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(updateReceipt).not.toHaveBeenCalled()
  })

  it('edición: cambiar solo el nº de albarán manda solo ese campo (sin líneas)', async () => {
    const { user, submit } = setup({ receipt: existing })
    await waitFor(() => expect(rowBoxes(0)[1]).toHaveValue('Filtro'))
    const note = screen.getByLabelText('Nº albarán proveedor')
    await user.clear(note)
    await user.type(note, 'ALB-2')
    await submit()
    await waitFor(() => expect(updateReceipt).toHaveBeenCalledTimes(1))
    expect(updateReceipt.mock.calls[0]).toEqual(['gr1', { supplierDeliveryNoteNumber: 'ALB-2' }])
  })

  it('edición: tocar una línea manda las líneas', async () => {
    const { user, submit } = setup({ receipt: existing })
    await waitFor(() => expect(rowBoxes(0)[1]).toHaveValue('Filtro'))
    await user.type(rowBoxes(1)[2], 'RP-1')
    await submit()
    await waitFor(() => expect(updateReceipt).toHaveBeenCalledTimes(1))
    const payload = updateReceipt.mock.calls[0][1] as { lines: Array<Record<string, unknown>> }
    expect(payload.lines).toHaveLength(2)
    expect(payload.lines[1].supplierReferenceSnapshot).toBe('RP-1')
  })

  it('un 400 con lines.1.nameSnapshot llega a la fila 2', async () => {
    updateReceipt.mockRejectedValue(badRequest([{ field: 'lines.1.nameSnapshot', message: 'Material demasiado largo' }]))
    const { user, submit } = setup({ receipt: existing })
    await waitFor(() => expect(rowBoxes(0)[1]).toHaveValue('Filtro'))
    await user.type(rowBoxes(1)[2], 'RP-1')
    await submit()
    expect(await screen.findByText('Material demasiado largo')).toBeInTheDocument()
    expect(rowBoxes(1)[1]).toHaveAttribute('aria-invalid', 'true')
    expect(rowBoxes(0)[1]).not.toHaveAttribute('aria-invalid')
    await waitFor(() => expect(rowBoxes(1)[1]).toHaveFocus())
  })

  it('un 400 con supplierDeliveryNoteNumber acaba en su campo y uno con lines.0.materialName en el banner', async () => {
    updateReceipt.mockRejectedValueOnce(badRequest([{ field: 'supplierDeliveryNoteNumber', message: 'Albarán demasiado largo' }]))
    const { user, submit } = setup({ receipt: existing })
    await waitFor(() => expect(rowBoxes(0)[1]).toHaveValue('Filtro'))
    await user.type(screen.getByLabelText('Nº albarán proveedor'), 'Z')
    await submit()
    expect(await screen.findByText('Albarán demasiado largo')).toBeInTheDocument()
    expect(screen.getByLabelText('Nº albarán proveedor')).toHaveAttribute('aria-invalid', 'true')
    updateReceipt.mockRejectedValueOnce(badRequest([{ field: 'lines.0.materialName', message: 'Nombre de material inválido' }]))
    await user.type(screen.getByLabelText('Nº albarán proveedor'), 'Y')
    await submit()
    expect(await screen.findByText('Nombre de material inválido')).toBeInTheDocument()
  })
})
