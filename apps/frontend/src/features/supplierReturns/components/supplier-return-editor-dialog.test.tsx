// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SupplierReturnEditorDialog } from '@/features/supplierReturns/components/supplier-return-editor-dialog'
import type { SupplierReturn } from '@/features/supplierReturns/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const createItem = vi.fn()
const updateItem = vi.fn()
vi.mock('@/features/supplierReturns/api/supplier-returns-api', () => ({
  createSupplierReturnRequest: (...args: unknown[]) => createItem(...args),
  updateSupplierReturnRequest: (...args: unknown[]) => updateItem(...args),
}))
vi.mock('@/features/suppliers/api/suppliers-api', () => ({
  getSuppliersRequest: async () => [{ id: 's1', name: 'Recambios Norte' }],
}))
vi.mock('@/features/materials/api/materials-api', () => ({
  getMaterialsRequest: async () => [{ id: 'm1', sku: 'F-1', name: 'Filtro' }],
}))

const rl = (name: string) => ({
  id: name,
  materialId: null,
  quantity: '1',
  unitCost: '5',
  supplierReferenceSnapshot: null,
  nameSnapshot: name,
})
const existing = {
  id: 'd1',
  supplierId: 's1',
  workOrderId: null,
  vehicleId: null,
  supplierReturnNumber: 'D-1',
  notes: null,
  lines: [rl('Filtro'), rl('Pastillas')],
} as unknown as SupplierReturn

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup(item: SupplierReturn | null = existing) {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <SupplierReturnEditorDialog open canWrite item={item} onOpenChange={vi.fn()} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    user,
    submit: async () => user.click(await screen.findByRole('button', { name: item ? 'Guardar cambios' : 'Crear devolución' })),
    name: (n: number) => screen.getByLabelText(`Nombre de la línea ${n}`),
    quantity: (n: number) => screen.getByLabelText(`Cantidad de la línea ${n}`),
    reference: (n: number) => screen.getByLabelText(`Referencia proveedor de la línea ${n}`),
  }
}

beforeEach(() => {
  createItem.mockReset()
  updateItem.mockReset()
  createItem.mockResolvedValue({ id: 'd2' })
  updateItem.mockResolvedValue({ id: 'd1' })
})

describe('SupplierReturnEditorDialog (T-0060)', () => {
  it('maxLength y contadores: nº devolución 60, notas 2000, nombre 200, referencia 60', async () => {
    const { name, reference } = setup()
    expect(screen.getByLabelText('Nº devolución proveedor')).toHaveAttribute('maxLength', '60')
    expect(screen.getByLabelText('Notas')).toHaveAttribute('maxLength', '2000')
    expect(name(1)).toHaveAttribute('maxLength', '200')
    expect(reference(1)).toHaveAttribute('maxLength', '60')
    expect(screen.getAllByText(/^\d+\/60$/).length).toBeGreaterThan(0)
  })

  it('nombre vacío: error al salir del campo solo en su fila y foco en la primera fila mala al enviar', async () => {
    const { user, submit, name } = setup()
    await user.clear(name(2))
    await user.tab()
    await waitFor(() => expect(name(2)).toHaveAttribute('aria-invalid', 'true'))
    expect(name(1)).not.toHaveAttribute('aria-invalid')
    await user.clear(name(1))
    await submit()
    await waitFor(() => expect(name(1)).toHaveFocus())
    expect(updateItem).not.toHaveBeenCalled()
  })

  it('cantidad vacía: Obligatorio bajo el campo', async () => {
    const { user, quantity } = setup()
    await user.clear(quantity(1))
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(quantity(1)).toHaveAttribute('aria-invalid', 'true')
  })

  it('nueva devolución sin proveedor: error y foco, sin enviar', async () => {
    const { user, submit, name } = setup(null)
    await user.type(name(1), 'Filtro')
    await submit()
    expect(await screen.findByText('Selecciona un proveedor')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/^Proveedor/)).toHaveFocus())
    expect(createItem).not.toHaveBeenCalled()
  })

  it('un 400 con lines.1.nameSnapshot llega a la fila 2 y con lines.0.supplierReferenceSnapshot a su campo', async () => {
    updateItem.mockRejectedValueOnce(
      badRequest([
        { field: 'lines.1.nameSnapshot', message: 'Nombre demasiado largo' },
        { field: 'lines.0.supplierReferenceSnapshot', message: 'Referencia demasiado larga' },
      ]),
    )
    const { submit, name, reference } = setup()
    await submit()
    expect(await screen.findByText('Nombre demasiado largo')).toBeInTheDocument()
    expect(screen.getByText('Referencia demasiado larga')).toBeInTheDocument()
    expect(name(2)).toHaveAttribute('aria-invalid', 'true')
    expect(name(1)).not.toHaveAttribute('aria-invalid')
    expect(reference(1)).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(reference(1)).toHaveFocus())
  })

  it('un campo desconocido (lines.0.materialName) cae en el banner', async () => {
    updateItem.mockRejectedValueOnce(badRequest([{ field: 'lines.0.materialName', message: 'Nombre de material inválido' }]))
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('Nombre de material inválido')).toBeInTheDocument()
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0)
  })

  it('al guardar: vacíos como undefined y cantidades tal cual', async () => {
    const { submit } = setup()
    await submit()
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1))
    const [id, payload] = updateItem.mock.calls[0] as [string, Record<string, unknown> & { lines: Array<Record<string, unknown>> }]
    expect(id).toBe('d1')
    expect(payload.workOrderId).toBeUndefined()
    expect(payload.notes).toBeUndefined()
    expect(payload.lines[0]).toMatchObject({ materialId: undefined, quantity: '1', unitCost: '5', supplierReferenceSnapshot: undefined })
  })
})
