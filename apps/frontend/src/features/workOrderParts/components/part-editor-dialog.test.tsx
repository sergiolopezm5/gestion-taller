// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { createWorkOrderPartRequest } from '@/features/workOrderParts/api/work-order-parts-api'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { PartEditorDialog } from './part-editor-dialog'

vi.mock('@/features/inventory/api/inventory-api', () => ({
  getInventoryRequest: vi.fn(async () => []),
  getSuggestedSalePriceRequest: vi.fn(async () => ({ suggestedNetUnitPrice: null })),
  getSupplierProductsRequest: vi.fn(async () => []),
}))
vi.mock('@/features/suppliers/api/suppliers-api', () => ({
  getSuppliersRequest: vi.fn(async () => []),
}))
vi.mock('@/features/workOrderParts/api/work-order-parts-api', () => ({
  createWorkOrderPartRequest: vi.fn(async () => ({})),
  updateWorkOrderPartRequest: vi.fn(async () => ({})),
}))

function renderDialog(part: WorkOrderPart | null = null) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppAlertProvider>
        <PartEditorDialog
          open
          onOpenChange={vi.fn()}
          workOrderId="wo1"
          part={part}
          presetServiceId="s1"
        />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
}

const inventoryPart = {
  id: 'p1',
  serviceId: 's1',
  laborId: null,
  inventoryItemId: 'inv1',
  nameSnapshot: 'Filtro de aceite',
  referenceSnapshot: 'F-100',
  quantity: '2',
  unitPriceSnapshot: '10',
  saleUnitPriceSnapshot: '10',
  saleDiscountPercent: null,
  subtotalSnapshot: '20',
  stockEffect: 'NONE',
  tags: ['urgente'],
  costSnapshot: '4',
} as unknown as WorkOrderPart

const precedes = (a: HTMLElement, b: HTMLElement) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

beforeEach(() => vi.mocked(createWorkOrderPartRequest).mockClear())

describe('PartEditorDialog · orden y «Más opciones»', () => {
  it('orden: buscador, nombre y referencia, cantidad, precio, descuento y «Más opciones»', async () => {
    renderDialog()
    const picker = await screen.findByRole('button', { name: /Buscar o seleccionar material/ })
    const name = screen.getByLabelText(/^Nombre/)
    const reference = screen.getByLabelText('Referencia')
    const quantity = screen.getByLabelText('Cantidad *')
    const price = screen.getByLabelText('Precio venta')
    const discount = screen.getByLabelText('Descuento %')
    const more = screen.getByRole('button', { name: /Más opciones/ })
    const chain = [picker, name, reference, quantity, price, discount, more]
    for (let i = 0; i < chain.length - 1; i += 1) expect(precedes(chain[i], chain[i + 1])).toBe(true)
  })

  it('«Más opciones» está plegado: proveedor, coste, dto. proveedor y tags no se ven', async () => {
    renderDialog()
    await screen.findByRole('button', { name: /Más opciones/ })
    for (const label of ['Proveedor', 'Coste', 'Dto. proveedor %', 'Tags (separadas por coma)']) {
      expect(screen.queryByLabelText(label)).toBeNull()
    }
  })

  it('al desplegar «Más opciones» aparecen proveedor, coste, dto. proveedor y tags, tras el descuento', async () => {
    renderDialog()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Más opciones/ }))
    const discount = screen.getByLabelText('Descuento %')
    for (const label of ['Proveedor', 'Coste', 'Dto. proveedor %', 'Tags (separadas por coma)']) {
      expect(precedes(discount, screen.getByLabelText(label))).toBe(true)
    }
  })

  it('el proveedor usa la primitiva Select (única en el formulario) y no hay otros <select> sueltos', async () => {
    const { baseElement } = renderDialog()
    // Plegado: ningún <select> en el formulario.
    await screen.findByRole('button', { name: /Más opciones/ })
    expect(baseElement.querySelectorAll('select')).toHaveLength(0)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Más opciones/ }))
    const selects = baseElement.querySelectorAll('select')
    expect(selects).toHaveLength(1)
    // Clases de la primitiva `components/ui/select.tsx`.
    expect(selects[0].className).toMatch(/rounded-control/)
    expect(selects[0].id).toBe('part-supplier')
  })
})

describe('PartEditorDialog · material de inventario', () => {
  it('nombre y referencia son de solo lectura con material de inventario', async () => {
    renderDialog(inventoryPart)
    const name = await screen.findByLabelText('Nombre')
    expect(name).toHaveAttribute('readonly')
    expect(name).not.toBeRequired()
    expect(screen.getByLabelText('Referencia')).toHaveAttribute('readonly')
    // Cantidad y precio siguen editables.
    expect(screen.getByLabelText('Cantidad *')).not.toHaveAttribute('readonly')
    expect(screen.getByLabelText('Precio venta')).not.toHaveAttribute('readonly')
  })

  it('sin inventario son editables y el nombre es obligatorio', async () => {
    renderDialog()
    const name = await screen.findByLabelText(/^Nombre/)
    expect(name).not.toHaveAttribute('readonly')
    expect(name).toBeRequired()
    expect(screen.getByLabelText('Referencia')).not.toHaveAttribute('readonly')
  })

  it('al editar, «Más opciones» sigue plegado aunque la línea tenga coste y tags', async () => {
    renderDialog(inventoryPart)
    await screen.findByLabelText('Nombre')
    expect(screen.queryByLabelText('Coste')).toBeNull()
    expect(screen.queryByLabelText('Tags (separadas por coma)')).toBeNull()
  })
})

describe('PartEditorDialog · guardar', () => {
  it('un material nuevo sin precio se crea con precio null, no 0', async () => {
    renderDialog()
    const name = await screen.findByLabelText(/^Nombre/)
    fireEvent.change(name, { target: { value: 'Pastillas' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear material' }))
    await waitFor(() => expect(createWorkOrderPartRequest).toHaveBeenCalled())
    expect(vi.mocked(createWorkOrderPartRequest).mock.calls[0][1]).toMatchObject({
      serviceId: 's1',
      nameSnapshot: 'Pastillas',
      unitPriceSnapshot: null,
      saleUnitPriceSnapshot: null,
    })
  })
})

describe('PartEditorDialog · material temporal desde el buscador', () => {
  it('un texto sin coincidencias en inventario pasa a ser el nombre del material temporal', async () => {
    renderDialog()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Buscar o seleccionar material/ }))
    const search = await screen.findByPlaceholderText('Buscar por nombre o referencia...')
    await user.type(search, 'Pastillas de freno{Enter}')

    await waitFor(() => expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Pastillas de freno'))
    // El selector muestra el material temporal y el nombre sigue editable.
    expect(screen.getByRole('button', { name: /Pastillas de freno/ })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nombre/)).not.toHaveAttribute('readonly')

    fireEvent.change(screen.getByLabelText('Cantidad *'), { target: { value: '1' } })
    fireEvent.submit(screen.getByLabelText(/^Nombre/).closest('form') as HTMLFormElement)
    await waitFor(() => expect(createWorkOrderPartRequest).toHaveBeenCalledTimes(1))
    expect(vi.mocked(createWorkOrderPartRequest).mock.calls[0][1]).toMatchObject({
      nameSnapshot: 'Pastillas de freno',
      inventoryItemId: null,
    })
  })

  it('un texto que coincide con un material del inventario lo selecciona', async () => {
    const { getInventoryRequest } = await import('@/features/inventory/api/inventory-api')
    vi.mocked(getInventoryRequest).mockResolvedValueOnce([
      { id: 'inv1', materialId: 'm1', onHand: 3, material: { name: 'Filtro de aceite', sku: 'F-100', brand: '' } },
    ] as never)
    renderDialog()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Buscar o seleccionar material/ }))
    await user.type(await screen.findByPlaceholderText('Buscar por nombre o referencia...'), 'f-100{Enter}')

    await waitFor(() => expect(screen.getByLabelText('Nombre')).toHaveValue('Filtro de aceite'))
    expect(screen.getByLabelText('Nombre')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Referencia')).toHaveValue('F-100')
  })

  it('al buscar y elegir un material del inventario se rellenan nombre y referencia', async () => {
    const { getInventoryRequest } = await import('@/features/inventory/api/inventory-api')
    vi.mocked(getInventoryRequest).mockResolvedValueOnce([
      { id: 'inv1', materialId: 'm1', onHand: 3, material: { name: 'Filtro de aceite', sku: 'F-100', brand: '' } },
      { id: 'inv2', materialId: 'm2', onHand: 1, material: { name: 'Filtro de aire', sku: 'A-200', brand: '' } },
    ] as never)
    renderDialog()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Buscar o seleccionar material/ }))
    await user.type(await screen.findByPlaceholderText('Buscar por nombre o referencia...'), 'aire')
    await user.click(await screen.findByRole('button', { name: /Filtro de aire/ }))

    await waitFor(() => expect(screen.getByLabelText('Nombre')).toHaveValue('Filtro de aire'))
    expect(screen.getByLabelText('Referencia')).toHaveValue('A-200')
    expect(screen.getByLabelText('Nombre')).toHaveAttribute('readonly')
  })
})
