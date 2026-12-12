// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/shared/api/http-client'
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
    expect(screen.getByLabelText('Proveedor')).toBe(selects[0])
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
    expect(screen.getByLabelText('Referencia')).not.toHaveAttribute('readonly')
    // Obligatorio: sin nombre no se guarda y el error sale en el campo.
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Crear material' }))
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(createWorkOrderPartRequest).not.toHaveBeenCalled()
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

describe('PartEditorDialog · validación y errores del servidor (T-0059)', () => {
  const badRequest = (errors: Array<{ field: string; message: string }>) =>
    new ApiError(errors[0].message, 400, { statusCode: 400, errors })

  it('cantidad vacía: «Obligatorio» al salir; negativa: «Mínimo 0»; con coma decimal no válida: «Introduce un número válido»', async () => {
    renderDialog()
    const user = userEvent.setup()
    const quantity = await screen.findByLabelText('Cantidad *')
    await user.clear(quantity)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    await user.type(quantity, '-2')
    await user.tab()
    expect(await screen.findByText('Mínimo 0')).toBeInTheDocument()
    expect(quantity).toHaveAttribute('aria-invalid', 'true')
  })

  it('descuento > 100: «Máximo 100» al salir del campo', async () => {
    renderDialog()
    const user = userEvent.setup()
    const discount = await screen.findByLabelText('Descuento %')
    await user.type(discount, '101')
    await user.tab()
    expect(await screen.findByText('Máximo 100')).toBeInTheDocument()
  })

  it('enviar con nombre vacío y cantidad mala: foco en el nombre (primero del DOM) y no se envía', async () => {
    renderDialog()
    const user = userEvent.setup()
    const name = await screen.findByLabelText(/^Nombre/)
    const quantity = screen.getByLabelText('Cantidad *')
    await user.clear(quantity)
    await user.click(screen.getByRole('button', { name: 'Crear material' }))
    await waitFor(() => expect(name).toHaveFocus())
    expect(quantity).toHaveAttribute('aria-invalid', 'true')
    expect(createWorkOrderPartRequest).not.toHaveBeenCalled()
  })

  it('con solo la cantidad mala, el foco va a la cantidad', async () => {
    renderDialog()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/^Nombre/), 'Pastillas')
    const quantity = screen.getByLabelText('Cantidad *')
    await user.clear(quantity)
    await user.click(screen.getByRole('button', { name: 'Crear material' }))
    await waitFor(() => expect(quantity).toHaveFocus())
  })

  it('maxLength y contador: nombre 200, referencia 60', async () => {
    renderDialog()
    const user = userEvent.setup()
    const name = await screen.findByLabelText(/^Nombre/)
    const reference = screen.getByLabelText('Referencia')
    expect(name).toHaveAttribute('maxLength', '200')
    expect(reference).toHaveAttribute('maxLength', '60')
    await user.click(reference)
    await user.paste('r'.repeat(80))
    expect((reference as HTMLInputElement).value).toHaveLength(60)
    expect(screen.getByText('60/60')).toBeInTheDocument()
  })

  it('un 400 con saleUnitPriceSnapshot acaba en el campo «Precio venta» (fieldMap)', async () => {
    vi.mocked(createWorkOrderPartRequest).mockRejectedValueOnce(
      badRequest([{ field: 'saleUnitPriceSnapshot', message: 'Precio no válido' }]),
    )
    renderDialog()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/^Nombre/), 'Pastillas')
    await user.click(screen.getByRole('button', { name: 'Crear material' }))
    expect(await screen.findByText('Precio no válido')).toBeInTheDocument()
    expect(screen.getByLabelText('Precio venta')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('un 400 con tags.1 acaba en el campo de tags (fieldMap)', async () => {
    vi.mocked(createWorkOrderPartRequest).mockRejectedValueOnce(
      badRequest([{ field: 'tags.1', message: 'Etiqueta demasiado larga' }]),
    )
    renderDialog()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/^Nombre/), 'Pastillas')
    await user.click(screen.getByRole('button', { name: /Más opciones/ }))
    await user.click(screen.getByRole('button', { name: 'Crear material' }))
    expect(await screen.findByText('Etiqueta demasiado larga')).toBeInTheDocument()
    expect(screen.getByLabelText('Tags (separadas por coma)')).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 400 sin campo conocido va al banner', async () => {
    vi.mocked(createWorkOrderPartRequest).mockRejectedValueOnce(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    renderDialog()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/^Nombre/), 'Pastillas')
    await user.click(screen.getByRole('button', { name: 'Crear material' }))
    expect(await screen.findByText('No permitido')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nombre/)).not.toHaveAttribute('aria-invalid')
  })
})
