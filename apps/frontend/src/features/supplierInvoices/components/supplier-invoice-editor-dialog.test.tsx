// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SupplierInvoiceEditorDialog } from '@/features/supplierInvoices/components/supplier-invoice-editor-dialog'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const createInvoice = vi.fn()
const updateInvoice = vi.fn()
vi.mock('@/features/supplierInvoices/api/supplier-invoices-api', () => ({
  createSupplierInvoiceRequest: (...args: unknown[]) => createInvoice(...args),
  updateSupplierInvoiceRequest: (...args: unknown[]) => updateInvoice(...args),
}))
vi.mock('@/features/suppliers/api/suppliers-api', () => ({
  getSuppliersRequest: async () => [
    { id: 's1', name: 'Recambios Norte' },
    { id: 's2', name: 'Distribuciones Sur' },
  ],
}))
vi.mock('@/features/goodsReceipts/api/goods-receipts-api', () => ({
  getGoodsReceiptsRequest: async () => [
    {
      id: 'g1',
      supplierId: 's1',
      internalNumber: 'AL-1',
      receivedAt: '2026-12-01T00:00:00.000Z',
      lines: [
        { id: 'gl1', materialId: 'm1', quantity: '2', unitCost: '10', supplierTaxPercent: '21', supplierDiscountPercent: null, supplierReferenceSnapshot: null, oemReferenceSnapshot: 'F-1', nameSnapshot: 'Filtro' },
      ],
    },
  ],
}))
vi.mock('@/features/inventory/api/inventory-api', () => ({
  getInventorySearchRequest: async () => [],
  getInventoryRequest: async () => [],
}))

const invoiceLine = (id: string, name: string) => ({
  id,
  materialId: null,
  goodsReceiptLineId: null,
  quantity: '2',
  unitCost: '10',
  supplierDiscountPercent: null,
  supplierTaxPercent: '21',
  supplierReferenceSnapshot: null,
  oemReferenceSnapshot: null,
  nameSnapshot: name,
})
const withLines = {
  id: 'inv1',
  supplierId: 's1',
  internalNumber: 'FP-1',
  invoiceNumber: 'F-100',
  invoiceDate: '2026-12-01T00:00:00.000Z',
  totalNet: '40',
  totalTax: '8.4',
  totalGross: '48.4',
  notes: null,
  receipts: [],
  lines: [invoiceLine('a', 'Filtro'), invoiceLine('b', 'Pastillas')],
} as unknown as SupplierInvoice
const manual = { ...withLines, id: 'inv2', lines: [], totalNet: '100', totalTax: '21', totalGross: '121' } as unknown as SupplierInvoice

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup(invoice: SupplierInvoice | null) {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <SupplierInvoiceEditorDialog open canWrite invoice={invoice} onOpenChange={vi.fn()} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    user,
    submit: async () => user.click(await screen.findByRole('button', { name: invoice ? 'Guardar cambios' : 'Crear factura' })),
    line: (label: string, n: number) => screen.getByLabelText(`${label} de la línea ${n}`),
    names: () => Array.from(document.querySelectorAll('tbody textarea')) as HTMLTextAreaElement[],
  }
}

beforeEach(() => {
  createInvoice.mockReset()
  updateInvoice.mockReset()
  createInvoice.mockResolvedValue({ id: 'inv3' })
  updateInvoice.mockResolvedValue({ id: 'inv1' })
})

describe('SupplierInvoiceEditorDialog (T-0060)', () => {
  it('maxLength: nº factura 60, notas 2000, ref. proveedor 60', async () => {
    const { line } = setup(withLines)
    expect(screen.getByLabelText('Nº factura proveedor')).toHaveAttribute('maxLength', '60')
    expect(screen.getByLabelText('Notas')).toHaveAttribute('maxLength', '2000')
    expect(line('Ref. proveedor', 1)).toHaveAttribute('maxLength', '60')
  })

  it('sin proveedor: error al enviar, foco en el proveedor y no se envía', async () => {
    const { submit } = setup(null)
    await submit()
    expect(await screen.findByText('Selecciona un proveedor')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/Proveedor/)).toHaveFocus())
    expect(createInvoice).not.toHaveBeenCalled()
  })

  it('con líneas los totales salen de ellas y los campos están bloqueados', async () => {
    setup(withLines)
    expect(screen.getByLabelText('Total neto')).toBeDisabled()
    expect(screen.getByLabelText('Total neto')).toHaveValue(40)
    expect(screen.getByLabelText('Total bruto')).toHaveValue(48.4)
  })

  it('manual sin líneas: los totales se escriben a mano y se envían tal cual', async () => {
    const { user, submit } = setup(manual)
    const net = screen.getByLabelText('Total neto')
    expect(net).not.toBeDisabled()
    await user.clear(net)
    await user.type(net, '55.5')
    await submit()
    await waitFor(() => expect(updateInvoice).toHaveBeenCalledTimes(1))
    const [id, payload] = updateInvoice.mock.calls[0] as [string, Record<string, unknown>]
    expect(id).toBe('inv2')
    expect(payload).toMatchObject({ totalNet: '55.5', totalTax: '21', totalGross: '121' })
    expect(payload.lines).toBeUndefined()
  })

  it('un 400 con totalNet acaba bajo el campo del importe', async () => {
    updateInvoice.mockRejectedValue(badRequest([{ field: 'totalNet', message: 'Importe no válido' }]))
    const { user, submit } = setup(manual)
    await user.type(screen.getByLabelText('Notas'), 'x')
    await submit()
    expect(await screen.findByText('Importe no válido')).toBeInTheDocument()
    expect(screen.getByLabelText('Total neto')).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(screen.getByLabelText('Total neto')).toHaveFocus())
  })

  it('línea con nombre vacío: error al salir de su campo y foco en la primera con error al enviar', async () => {
    const { user, submit, names } = setup(withLines)
    await user.clear(names()[1])
    await user.tab()
    await waitFor(() => expect(names()[1]).toHaveAttribute('aria-invalid', 'true'))
    await user.clear(names()[0])
    await submit()
    await waitFor(() => expect(names()[0]).toHaveFocus())
    expect(updateInvoice).not.toHaveBeenCalled()
  })

  it('un 400 con lines.1.nameSnapshot llega a la fila 2 y lines.0.materialName cae en el banner', async () => {
    updateInvoice.mockRejectedValueOnce(badRequest([{ field: 'lines.1.nameSnapshot', message: 'Material demasiado largo' }]))
    const { user, submit, names } = setup(withLines)
    await user.type(screen.getByLabelText('Nº factura proveedor'), 'Z')
    await submit()
    expect(await screen.findByText('Material demasiado largo')).toBeInTheDocument()
    expect(names()[1]).toHaveAttribute('aria-invalid', 'true')
    expect(names()[0]).not.toHaveAttribute('aria-invalid')
    updateInvoice.mockRejectedValueOnce(badRequest([{ field: 'lines.0.materialName', message: 'Nombre de material inválido' }]))
    await user.type(screen.getByLabelText('Nº factura proveedor'), 'Y')
    await submit()
    expect(await screen.findByText('Nombre de material inválido')).toBeInTheDocument()
  })

  it('en edición las líneas solo se envían si cambiaron', async () => {
    const first = setup(withLines)
    await first.user.type(screen.getByLabelText('Nº factura proveedor'), 'Z')
    await first.submit()
    await waitFor(() => expect(updateInvoice).toHaveBeenCalledTimes(1))
    expect((updateInvoice.mock.calls[0][1] as Record<string, unknown>).lines).toBeUndefined()
  })

  it('en edición tocar una línea envía todas las líneas', async () => {
    const { user, submit, line } = setup(withLines)
    await user.type(line('Ref. proveedor', 2), 'RP-2')
    await submit()
    await waitFor(() => expect(updateInvoice).toHaveBeenCalledTimes(1))
    const payload = updateInvoice.mock.calls[0][1] as { lines: Array<Record<string, unknown>> }
    expect(payload.lines).toHaveLength(2)
    expect(payload.lines[1].supplierReferenceSnapshot).toBe('RP-2')
  })

  it('cambiar de proveedor con líneas pide confirmación; si se cancela, nada cambia', async () => {
    setup(withLines)
    await screen.findByRole('option', { name: 'Distribuciones Sur' })
    fireEvent.change(screen.getByLabelText(/Proveedor/), { target: { value: 's2' } })
    expect(await screen.findByText(/limpiará albaranes seleccionados/)).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: /Cancelar/ }))
    await waitFor(() => expect(screen.queryByText(/limpiará albaranes seleccionados/)).toBeNull())
    expect(screen.getByLabelText(/Proveedor/)).toHaveValue('s1')
    expect(screen.getAllByLabelText(/Cantidad de la línea/)).toHaveLength(2)
  })

  it('cambiar de proveedor y aceptar vacía las líneas', async () => {
    setup(withLines)
    await screen.findByRole('option', { name: 'Distribuciones Sur' })
    fireEvent.change(screen.getByLabelText(/Proveedor/), { target: { value: 's2' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar proveedor' }))
    await waitFor(() => expect(screen.queryAllByLabelText(/Cantidad de la línea/)).toHaveLength(0))
    expect(screen.getByLabelText(/Proveedor/)).toHaveValue('s2')
  })

  it('marcar un albarán con líneas existentes pide confirmación y, al aceptar, las reemplaza por las del albarán', async () => {
    setup({ ...withLines, id: 'inv9' } as SupplierInvoice)
    const checkbox = await screen.findByRole('checkbox')
    fireEvent.click(checkbox)
    expect(await screen.findByText(/reemplazará todas las líneas actuales/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reemplazar líneas' }))
    await waitFor(() => expect(screen.getAllByLabelText(/Cantidad de la línea/)).toHaveLength(1))
    expect(screen.getByDisplayValue('Filtro')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Pastillas')).toBeNull()
  })
})
