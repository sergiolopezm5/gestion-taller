// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { setMobileViewport } from '@/test/setup'
import { WORK_ORDER_HEADER_EXPANDED_KEY, WorkOrderDetailHeader } from './work-order-detail-header'

const state = vi.hoisted(() => ({ role: 'ADMIN' as string, hasShelf: false }))

vi.mock('@/features/auth/model/auth-store', () => ({
  useAuth: () => ({ user: { role: state.role } }),
}))
vi.mock('@/features/assistant/hooks/use-assistant', () => ({ useAssistantEnabled: () => true }))
vi.mock('@/features/assistant/hooks/assistant-context', () => ({
  useAssistantPanel: () => ({ open: vi.fn() }),
}))
vi.mock('@/features/shelves/components/work-order-shelf-control', () => ({
  WorkOrderShelfControl: ({ hideWhenEmpty }: { hideWhenEmpty?: boolean }) =>
    state.hasShelf ? <span>Estantería A1</span> : hideWhenEmpty ? null : <span>Sin estantería</span>,
}))
vi.mock('@/features/workOrders/components/work-order-summary-cards', () => ({
  WorkOrderSummaryCards: () => <div data-testid="summary-cards" />,
}))
vi.mock('@/features/workOrders/components/work-order-tags-bar', () => ({
  WorkOrderTagsBar: () => <button type="button">Nuevo tag</button>,
}))
vi.mock('@/features/workOrders/components/work-order-title-editor', () => ({
  WorkOrderTitleEditor: ({ order }: { order: { title?: string } }) => <h2>{order.title}</h2>,
}))
vi.mock('@/features/workOrders/components/work-order-status-menu', () => ({
  WorkOrderStatusButton: () => <button type="button">Cambiar estado</button>,
}))
vi.mock('@/features/workOrders/components/work-order-planning-controls', () => ({
  WorkOrderPrioritySelect: ({ compact }: { compact?: boolean }) => (
    <button type="button">{compact ? 'Prioridad (icono)' : <span data-priority-extra>Prioridad: Normal</span>}</button>
  ),
  WorkOrderPromiseEditor: ({ promisedAt }: { promisedAt?: string | null }) => (
    <span>{promisedAt ? 'Entrega fijada' : 'Sin fecha de entrega'}</span>
  ),
}))
vi.mock('@/shared/ui/app-shell/mobile-detail-topbar', () => ({ useMobileDetailTopbar: () => undefined }))
vi.mock('@/features/shelves/hooks/use-shelves', () => ({
  useWorkOrderShelf: () => ({ data: state.hasShelf ? { stagingSlot: { code: 'A1' } } : null }),
}))
vi.mock('@/features/vehicleFluids/components/fluids-quick-access', () => ({
  FluidsQuickButton: () => <button type="button" aria-label="Fluidos y capacidades" />,
}))
vi.mock('@/features/workOrders/components/work-order-consent-section', () => ({
  WorkOrderConsentSection: () => <div data-testid="consent-card">Consentimiento pendiente</div>,
}))

const baseOrder = {
  id: 'wo1',
  internalNumber: 42,
  title: 'Revisión general',
  status: 'IN_PROGRESS',
  priority: 'NORMAL',
  notes: 'Ruido al frenar',
  km: 120000,
  promisedAt: null,
  tags: [],
  tagColors: {},
  invoicedAt: null,
  customer: { id: 'c1', name: 'Marta Ruiz', phone: '600111222' },
  vehicle: { id: 'v1', plate: '1234ABC', brand: 'Seat', model: 'Ibiza', vin: 'VIN0001XYZ' },
} as unknown as WorkOrderDetail

function renderHeader(
  order: Partial<WorkOrderDetail> = {},
  props: Partial<React.ComponentProps<typeof WorkOrderDetailHeader>> = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <WorkOrderDetailHeader order={{ ...baseOrder, ...order } as WorkOrderDetail} {...props} />
    </QueryClientProvider>,
  )
}

async function openMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'Más acciones' }))
  return screen.findByRole('menu')
}

beforeEach(() => {
  window.localStorage.clear()
  state.role = 'ADMIN'
  state.hasShelf = false
  // Radix en jsdom
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.setPointerCapture ??= () => undefined
  Element.prototype.releasePointerCapture ??= () => undefined
  Element.prototype.scrollIntoView ??= () => undefined
})
afterEach(cleanup)

describe('WorkOrderDetailHeader · escritorio', () => {
  it('compacta: todos los controles y los tags siempre; 3 líneas de datos; sin presencia', () => {
    renderHeader()
    expect(screen.getByText('Sin fecha de entrega')).toBeTruthy()
    expect(screen.getByText('Sin estantería')).toBeTruthy()
    expect(screen.getByText('Nuevo tag')).toBeTruthy()
    expect(screen.queryByTestId('summary-cards')).toBeNull()
    const summary = screen.getByTestId('wo-header-summary')
    expect(summary.textContent).toContain('Marta Ruiz · 600111222')
    expect(summary.textContent).toContain('1234ABC · Seat Ibiza · VIN VIN0001XYZ')
    expect(summary.textContent).toContain('Ruido al frenar')
    expect(screen.queryByText(/En el taller desde|fuera del taller/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Más información' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('la línea compacta del vehículo lleva el acceso rápido a fluidos (T-0082)', () => {
    renderHeader()
    const summary = screen.getByTestId('wo-header-summary')
    const button = within(summary).getByRole('button', { name: 'Fluidos y capacidades' })
    expect(button.parentElement?.textContent).toContain('1234ABC · Seat Ibiza')
    expect(button.parentElement?.textContent).not.toContain('Marta Ruiz')
  })

  it('sin cliente ni vehículo lo dice; sin notas no hay línea de notas', () => {
    renderHeader({ customer: null, vehicle: null, notes: null } as never)
    const summary = screen.getByTestId('wo-header-summary')
    expect(summary.textContent).toContain('Cliente sin asignar')
    expect(summary.textContent).toContain('Vehículo sin asignar')
    expect(summary.querySelectorAll('p')).toHaveLength(2)
  })

  it('con todo completo no hay avisos en las líneas de datos', () => {
    renderHeader()
    const summary = screen.getByTestId('wo-header-summary')
    expect(summary.querySelector('.text-warning')).toBeNull()
    expect(summary.textContent).not.toContain('Falta')
  })

  it('avisa en amarillo de lo que falta en cliente y vehículo; los km no salen en la compacta (D-317, D-335)', () => {
    renderHeader({
      customer: { id: 'c1', name: 'Marta Ruiz', phone: null },
      vehicle: { id: 'v1', plate: '1234ABC', brand: 'Seat', model: 'Ibiza', vin: null },
      km: null,
    } as never)
    const summary = screen.getByTestId('wo-header-summary')
    expect(summary.querySelector('[title="Falta teléfono"] svg')?.getAttribute('class')).toContain('text-warning')
    expect(summary.querySelector('[title="Falta VIN"] svg')?.getAttribute('class')).toContain('text-warning')
    expect(summary.textContent).not.toContain('Kilómetros')
    expect(summary.querySelector('[title="Falta km"]')).toBeNull()
  })

  it('cliente y vehículo temporales salen en sus líneas', () => {
    renderHeader({
      customer: null,
      vehicle: null,
      customerContactName: 'Luis',
      customerContactPhone: '699000000',
      vehiclePlateText: '9999ZZZ',
      vehicleBrandText: 'Ford',
      vehicleModelText: 'Focus',
    } as never)
    const summary = screen.getByTestId('wo-header-summary')
    expect(summary.textContent).toContain('Luis · 699000000')
    expect(summary.textContent).toContain('9999ZZZ · Ford Focus')
  })

  it('cliente y vehículo en dos columnas y las notas debajo a todo el ancho (D-335)', () => {
    renderHeader()
    const summary = screen.getByTestId('wo-header-summary')
    expect(summary.className).toContain('md:grid-cols-2')
    expect(screen.getByText('Ruido al frenar').closest('div')?.className).toContain('md:col-span-2')
  })

  it('«Nuevo tag» va en la fila de controles, detrás de la entrega', () => {
    renderHeader()
    const controls = screen.getByTestId('wo-header-controls')
    expect(controls.className).toContain('flex-wrap')
    expect(controls.lastElementChild?.textContent).toBe('Nuevo tag')
  })

  it('firma pendiente encima de «Más información»; firmada, no sale', () => {
    const { unmount } = renderHeader({ consent: null } as never)
    const card = screen.getByTestId('consent-card')
    const toggle = screen.getByRole('button', { name: 'Más información' })
    expect(card.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    unmount()
    renderHeader({ consent: { signedAt: '2026-12-10T09:00:00Z' } } as never)
    expect(screen.queryByTestId('consent-card')).toBeNull()
  })

  it('en escritorio la prioridad siempre lleva texto', () => {
    renderHeader()
    expect(screen.getByText('Prioridad: Normal')).toBeTruthy()
  })

  it('la estantería no se ve en una OT cerrada', () => {
    state.hasShelf = true
    renderHeader({ status: 'DELIVERED' })
    expect(screen.queryByText('Estantería A1')).toBeNull()
    expect(screen.queryByText('Sin estantería')).toBeNull()
  })

  it('ampliada: tarjetas en lugar de las líneas de datos (sin duplicados)', async () => {
    renderHeader()
    await userEvent.click(screen.getByRole('button', { name: 'Más información' }))
    expect(screen.getByTestId('summary-cards')).toBeTruthy()
    expect(screen.queryByTestId('wo-header-summary')).toBeNull()
    expect(screen.queryByText(/Marta Ruiz/)).toBeNull()
    expect(screen.queryByText(/1234ABC/)).toBeNull()
    expect(screen.queryByTestId('wo-header-presence')).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Menos información' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
  })
})

describe('WorkOrderDetailHeader · móvil', () => {
  beforeEach(() => setMobileViewport(true))
  afterEach(() => setMobileViewport(false))

  it('compacta: sin controles vacíos ni «Nuevo tag»', () => {
    renderHeader()
    expect(screen.queryByText('Sin fecha de entrega')).toBeNull()
    expect(screen.queryByText('Sin estantería')).toBeNull()
    expect(screen.queryByText('Nuevo tag')).toBeNull()
    expect(screen.getByTestId('wo-header-summary')).toBeTruthy()
  })

  it('compacta: estantería y entrega en la misma fila si las hay, tags de solo lectura', () => {
    state.hasShelf = true
    renderHeader({ promisedAt: '2030-01-01T10:00:00.000Z', tags: ['urgente'] })
    const controls = screen.getByTestId('wo-header-controls')
    expect(controls.textContent).toContain('Estantería A1')
    expect(controls.textContent).toContain('Entrega fijada')
    expect(screen.getByText('urgente')).toBeTruthy()
    expect(screen.queryByText('Nuevo tag')).toBeNull()
  })

  it('compacta sin medidas (jsdom): tags en su fila, sin «Nuevo tag» y prioridad con la bandera', () => {
    renderHeader({ tags: ['urgente'] })
    expect(screen.getByTestId('wo-header-tags').textContent).toContain('urgente')
    expect(screen.getByTestId('wo-header-controls').textContent).not.toContain('urgente')
    expect(screen.queryByText('Nuevo tag')).toBeNull()
    expect(screen.getByText('Prioridad (icono)')).toBeTruthy()
  })

  it('compacta con sitio: tags, texto de la prioridad y «Nuevo tag» en la línea de estado (D-335)', () => {
    // Fila de 400 px; cada elemento mide 60 px (el texto y la flecha de la prioridad, 20).
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const width = this.hasAttribute('data-priority-extra') ? 20 : 60
      return { width, height: 44, top: 0, left: 0, right: width, bottom: 44, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    })
    try {
      renderHeader({ tags: ['urgente'] })
      const controls = screen.getByTestId('wo-header-controls')
      expect(controls.textContent).toContain('urgente')
      expect(controls.textContent).toContain('Nuevo tag')
      expect(controls.textContent).toContain('Prioridad: Normal')
      expect(screen.queryByTestId('wo-header-tags')).toBeNull()
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('compacta con fecha: los tags bajan a su fila aunque quepan, con «Nuevo tag» detrás si cabe', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ width: 60, height: 44, top: 0, left: 0, right: 60, bottom: 44, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
    )
    try {
      renderHeader({ tags: ['urgente'], promisedAt: '2030-01-01T10:00:00.000Z' })
      expect(screen.getByTestId('wo-header-controls').textContent).not.toContain('urgente')
      const tagsRow = screen.getByTestId('wo-header-tags')
      expect(tagsRow.textContent).toContain('urgente')
      expect(tagsRow.textContent).toContain('Nuevo tag')
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('compacta con estantería o fecha: la prioridad, solo con el icono', () => {
    renderHeader({ promisedAt: '2030-01-01T10:00:00.000Z' })
    expect(screen.getByText('Prioridad (icono)')).toBeTruthy()
    cleanup()
    state.hasShelf = true
    renderHeader()
    expect(screen.getByText('Prioridad (icono)')).toBeTruthy()
  })

  it('ampliada: controles vacíos, «Nuevo tag» y la presencia antes de las tarjetas', async () => {
    renderHeader({ checkedInAt: null, checkedOutAt: null } as never)
    await userEvent.click(screen.getByRole('button', { name: 'Más información' }))
    expect(screen.getByText('Sin fecha de entrega')).toBeTruthy()
    expect(screen.getByText('Sin estantería')).toBeTruthy()
    expect(screen.getByText('Nuevo tag')).toBeTruthy()
    const presence = screen.getByTestId('wo-header-presence')
    expect(presence.textContent).toBe('Vehículo fuera del taller')
    const cards = screen.getByTestId('summary-cards')
    expect(presence.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('WorkOrderDetailHeader · persistencia', () => {
  it('guarda la preferencia y la recupera al remontar', async () => {
    const first = renderHeader()
    await userEvent.click(screen.getByRole('button', { name: 'Más información' }))
    expect(window.localStorage.getItem(WORK_ORDER_HEADER_EXPANDED_KEY)).toBe('1')
    first.unmount()
    renderHeader()
    expect(screen.getByTestId('summary-cards')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Menos información' }))
    expect(window.localStorage.getItem(WORK_ORDER_HEADER_EXPANDED_KEY)).toBe('0')
  })

  it("con '0' arranca compacta", () => {
    window.localStorage.setItem(WORK_ORDER_HEADER_EXPANDED_KEY, '0')
    renderHeader()
    expect(screen.queryByTestId('summary-cards')).toBeNull()
    expect(screen.getByTestId('wo-header-summary')).toBeTruthy()
  })

  it('usa la clave documentada', () => {
    expect(WORK_ORDER_HEADER_EXPANDED_KEY).toBe('gt:work-order-detail:header-expanded')
  })
})

describe('WorkOrderDetailHeader · menú ⋮', () => {
  const handlers = {
    onInvoice: vi.fn(),
    onDelete: vi.fn(),
    onOpenPurchaseRequest: vi.fn(),
  }
  const has = (name: string) => screen.queryByRole('menuitem', { name }) !== null

  it('ADMIN con OT sin facturar: Asistente, Facturar, Solicitud y Eliminar', async () => {
    renderHeader({}, handlers)
    await openMenu()
    expect(has('Asistente')).toBe(true)
    expect(has('Facturar')).toBe(true)
    expect(has('Solicitud de compra')).toBe(true)
    expect(has('Eliminar orden')).toBe(true)
    expect(has('Detalles de la OT')).toBe(false)
  })

  it('MECHANIC: sin Facturar ni Eliminar', async () => {
    state.role = 'MECHANIC'
    renderHeader({}, handlers)
    await openMenu()
    expect(has('Asistente')).toBe(true)
    expect(has('Solicitud de compra')).toBe(true)
    expect(has('Facturar')).toBe(false)
    expect(has('Eliminar orden')).toBe(false)
  })

  it('facturada con ADMIN: sin Facturar, Asistente, Solicitud ni Eliminar', async () => {
    renderHeader({ invoicedAt: '2030-01-01T10:00:00.000Z' } as never, handlers)
    await userEvent.click(screen.getByRole('button', { name: 'Más acciones' }))
    expect(screen.queryByRole('menuitem')).toBeNull()
  })

  it('facturada con SUPERADMIN: solo Eliminar', async () => {
    state.role = 'SUPERADMIN'
    renderHeader({ invoicedAt: '2030-01-01T10:00:00.000Z' } as never, handlers)
    await openMenu()
    expect(has('Eliminar orden')).toBe(true)
    expect(has('Facturar')).toBe(false)
    expect(has('Asistente')).toBe(false)
    expect(has('Solicitud de compra')).toBe(false)
  })

  it('«Detalles de la OT» solo si se pasa onOpenDetails y lo invoca', async () => {
    const onOpenDetails = vi.fn()
    renderHeader({}, { ...handlers, onOpenDetails })
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Detalles de la OT' }))
    expect(onOpenDetails).toHaveBeenCalledTimes(1)
  })
})
