// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SupplierRectificationInvoiceEditorDialog } from '@/features/supplierRectificationInvoices/components/supplier-rectification-invoice-editor-dialog'
import {
  supplierRectificationFormSchema,
  type SupplierRectificationFormValues,
} from '@/features/supplierRectificationInvoices/model/supplier-rectification-form-schema'
import type { SupplierRectificationInvoice } from '@/features/supplierRectificationInvoices/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const createItem = vi.fn()
const updateItem = vi.fn()
vi.mock('@/features/supplierRectificationInvoices/api/supplier-rectification-invoices-api', () => ({
  createSupplierRectificationInvoiceRequest: (...args: unknown[]) => createItem(...args),
  updateSupplierRectificationInvoiceRequest: (...args: unknown[]) => updateItem(...args),
}))
vi.mock('@/features/suppliers/api/suppliers-api', () => ({
  getSuppliersRequest: async () => [{ id: 's1', name: 'Recambios Norte' }],
}))
vi.mock('@/features/supplierInvoices/api/supplier-invoices-api', () => ({
  getSupplierInvoicesRequest: async () => [{ id: 'i1', supplierId: 's1', internalNumber: 'FP-1', invoiceNumber: 'F-100' }],
}))
vi.mock('@/features/supplierReturns/api/supplier-returns-api', () => ({
  getSupplierReturnsRequest: async () => [],
}))

const rl = (name: string) => ({ id: name, nameSnapshot: name, quantity: '1', unitCost: '5' })
const existing = {
  id: 'r1',
  supplierId: 's1',
  supplierInvoiceId: 'i1',
  supplierReturnId: null,
  supplierRectificationNumber: 'R-1',
  type: 'PARTIAL',
  invoiceDate: '2026-12-01T00:00:00.000Z',
  notes: null,
  lines: [rl('Filtro'), rl('Pastillas')],
} as unknown as SupplierRectificationInvoice

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup(item: SupplierRectificationInvoice | null = existing) {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <SupplierRectificationInvoiceEditorDialog open canWrite item={item} onOpenChange={vi.fn()} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    user,
    submit: async () => user.click(await screen.findByRole('button', { name: item ? 'Guardar cambios' : 'Crear rectificativa' })),
    description: (n: number) => screen.getByLabelText(`Descripción de la línea ${n}`),
    quantity: (n: number) => screen.getByLabelText(`Cantidad de la línea ${n}`),
  }
}

beforeEach(() => {
  createItem.mockReset()
  updateItem.mockReset()
  createItem.mockResolvedValue({ id: 'r2' })
  updateItem.mockResolvedValue({ id: 'r1' })
})

describe('supplierRectificationFormSchema (T-0060)', () => {
  const values = (patch: Partial<SupplierRectificationFormValues>): SupplierRectificationFormValues => ({
    supplierId: 's1',
    supplierInvoiceId: 'i1',
    supplierReturnId: '',
    supplierRectificationNumber: '',
    type: 'PARTIAL',
    invoiceDate: '2026-12-01',
    notes: '',
    lines: [{ nameSnapshot: 'Filtro', quantity: '1', unitCost: '' }],
    ...patch,
  })
  const paths = (v: SupplierRectificationFormValues) => {
    const r = supplierRectificationFormSchema.safeParse(v)
    return r.success ? [] : r.error.issues.map((i) => i.path.join('.'))
  }

  it('importes «abc», negativos y con dos puntos se rechazan en su ruta; vacío y decimales pasan', () => {
    expect(paths(values({ lines: [{ nameSnapshot: 'a', quantity: 'abc', unitCost: '1' }] }))).toEqual(['lines.0.quantity'])
    expect(paths(values({ lines: [{ nameSnapshot: 'a', quantity: '1', unitCost: '1.2.3' }] }))).toEqual(['lines.0.unitCost'])
    expect(paths(values({ lines: [{ nameSnapshot: 'a', quantity: '-1', unitCost: '' }] }))).toEqual(['lines.0.quantity'])
    expect(paths(values({ lines: [{ nameSnapshot: 'a', quantity: '0.5', unitCost: '10.25' }] }))).toEqual([])
  })

  it('sin líneas, sin proveedor o sin factura', () => {
    expect(paths(values({ lines: [] }))).toEqual(['lines'])
    expect(paths(values({ supplierId: '', supplierInvoiceId: '' }))).toEqual(['supplierId', 'supplierInvoiceId'])
  })
})

describe('SupplierRectificationInvoiceEditorDialog (T-0060)', () => {
  it('maxLength: nº rectificativa 60, notas 2000, descripción 200', async () => {
    const { description } = setup()
    expect(screen.getByLabelText('Nº rectificativa proveedor')).toHaveAttribute('maxLength', '60')
    expect(screen.getByLabelText('Notas')).toHaveAttribute('maxLength', '2000')
    expect(description(1)).toHaveAttribute('maxLength', '200')
  })

  it('descripción vacía: error al salir y, al enviar, foco en la primera fila con error', async () => {
    const { user, submit, description } = setup()
    await user.clear(description(2))
    await user.tab()
    await waitFor(() => expect(description(2)).toHaveAttribute('aria-invalid', 'true'))
    expect(description(1)).not.toHaveAttribute('aria-invalid')
    await user.clear(description(1))
    await submit()
    await waitFor(() => expect(description(1)).toHaveFocus())
    expect(updateItem).not.toHaveBeenCalled()
  })

  it('nueva rectificativa sin proveedor ni factura: errores y foco en el proveedor', async () => {
    const { user, submit, description } = setup(null)
    await user.type(description(1), 'Filtro')
    await submit()
    expect(await screen.findByText('Selecciona un proveedor')).toBeInTheDocument()
    expect(screen.getByText('Selecciona una factura')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/^Proveedor/)).toHaveFocus())
    expect(createItem).not.toHaveBeenCalled()
  })

  it('un 400 con lines.1.nameSnapshot llega a la fila 2', async () => {
    updateItem.mockRejectedValueOnce(badRequest([{ field: 'lines.1.nameSnapshot', message: 'Descripción demasiado larga' }]))
    const { submit, description } = setup()
    await submit()
    expect(await screen.findByText('Descripción demasiado larga')).toBeInTheDocument()
    expect(description(2)).toHaveAttribute('aria-invalid', 'true')
    expect(description(1)).not.toHaveAttribute('aria-invalid')
    await waitFor(() => expect(description(2)).toHaveFocus())
  })

  it('un 400 con lines.0.unitCost acaba en el coste y supplierRectificationNumber en su campo', async () => {
    updateItem.mockRejectedValueOnce(
      badRequest([
        { field: 'lines.0.unitCost', message: 'Coste inválido' },
        { field: 'supplierRectificationNumber', message: 'Número demasiado largo' },
      ]),
    )
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('Coste inválido')).toBeInTheDocument()
    expect(screen.getByText('Número demasiado largo')).toBeInTheDocument()
    expect(screen.getByLabelText('Coste de la línea 1')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Nº rectificativa proveedor')).toHaveAttribute('aria-invalid', 'true')
  })

  it('un campo desconocido (lines.0.materialName) cae en el banner', async () => {
    updateItem.mockRejectedValueOnce(badRequest([{ field: 'lines.0.materialName', message: 'Nombre de material inválido' }]))
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('Nombre de material inválido')).toBeInTheDocument()
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0)
  })

  it('añadir y eliminar líneas; la última no se puede eliminar', async () => {
    const { user } = setup(null)
    await user.click(screen.getByRole('button', { name: 'Añadir línea' }))
    expect(screen.getAllByRole('button', { name: 'Eliminar' })).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar' })[0])
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Eliminar' })).toHaveLength(1))
    expect(screen.getByRole('button', { name: 'Eliminar' })).toBeDisabled()
  })

  it('al guardar manda las líneas con coste vacío como undefined', async () => {
    const { submit } = setup({ ...existing, lines: [{ ...rl('Filtro'), unitCost: null }] } as unknown as SupplierRectificationInvoice)
    await submit()
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1))
    const payload = updateItem.mock.calls[0][1] as { lines: Array<Record<string, unknown>> }
    expect(payload.lines).toEqual([{ nameSnapshot: 'Filtro', quantity: '1', unitCost: undefined }])
  })
})
