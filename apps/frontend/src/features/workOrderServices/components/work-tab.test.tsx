// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/shared/api/http-client'
import { SESSION_EXPIRED_MESSAGE } from '@/shared/api/session-expiry'
import { queryClient } from '@/shared/api/query-client'
import { setMobileViewport } from '@/test/setup'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { WorkOrderReadOnlyContext } from '@/features/workOrders/model/work-order-read-only-context'
import * as servicesApi from '@/features/workOrderServices/api/work-order-services-api'
import * as partsApi from '@/features/workOrderParts/api/work-order-parts-api'
import * as inspectionsApi from '@/features/workOrderInspections/api/work-order-inspections-api'
import * as inventoryApi from '@/features/inventory/api/inventory-api'
import type { WorkOrderService, WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { WorkTab } from './work-tab'

vi.mock('@/features/auth/model/auth-store', () => ({
  useAuth: () => ({ user: { role: 'ADMIN', userId: 'u1' } }),
}))
vi.mock('@/features/settings/hooks/use-labor-defaults', () => ({ useDefaultLaborRate: () => '40' }))
vi.mock('@/features/inventory/api/inventory-api', () => ({ getInventorySettingsRequest: vi.fn() }))
vi.mock('@/features/workOrderServices/api/work-order-services-api', () => ({
  getWorkOrderServicesRequest: vi.fn(),
  getWorkOrderLaborsRequest: vi.fn(),
  createWorkOrderServiceRequest: vi.fn(),
  deleteWorkOrderServiceRequest: vi.fn(),
  reorderWorkOrderServicesRequest: vi.fn(),
  createWorkOrderLaborRequest: vi.fn(),
  deleteWorkOrderLaborRequest: vi.fn(),
  reorderWorkOrderLaborsRequest: vi.fn(),
  updateWorkOrderLaborRequest: vi.fn(),
  updateWorkOrderServiceRequest: vi.fn(),
}))
vi.mock('@/features/workOrderParts/api/work-order-parts-api', () => ({
  getWorkOrderPartsRequest: vi.fn(),
  createWorkOrderPartRequest: vi.fn(),
  deleteWorkOrderPartRequest: vi.fn(),
  reorderWorkOrderPartsRequest: vi.fn(),
  updateWorkOrderPartRequest: vi.fn(),
}))
vi.mock('@/features/workOrderInspections/api/work-order-inspections-api', () => ({
  getWorkOrderInspectionsRequest: vi.fn(async () => []),
  applyInspectionTemplateToServiceRequest: vi.fn(),
  unlinkServiceInspectionRequest: vi.fn(),
}))
vi.mock('@/features/timeEntries/api/time-entries-api', () => ({
  getTimeEntriesRequest: vi.fn(async () => []),
  stopEntryRequest: vi.fn(),
  adminDeleteEntryRequest: vi.fn(),
}))
vi.mock('@/features/serviceTemplates/components/save-service-as-template-dialog', () => ({
  SaveServiceAsTemplateDialog: () => null,
}))
vi.mock('@/features/serviceTemplates/components/apply-service-template-dialog', () => ({
  ApplyServiceTemplateDialog: () => null,
}))
vi.mock('@/features/workOrderInspections/components/apply-inspection-template-dialog', () => ({
  ApplyInspectionTemplateDialog: () => null,
}))
vi.mock('@/features/timeEntries/components/start-timer-modal', () => ({ StartTimerModal: () => null }))
vi.mock('@/features/timeEntries/components/admin-create-entry-dialog', () => ({
  AdminCreateEntryDialog: () => null,
}))
vi.mock('@/features/workOrderServices/components/material-lookup-input', () => ({
  MaterialLookupInput: ({
    value,
    searchBy,
    onInputChange,
    onFreeTextChange,
    onBlurCommit,
  }: {
    value: string
    searchBy: 'name' | 'sku'
    onInputChange?: (value: string) => void
    onFreeTextChange?: (value: string) => void
    onBlurCommit?: () => void
  }) => (
    <input
      defaultValue={value}
      aria-label={searchBy === 'name' ? 'Nombre del material' : 'Referencia del material'}
      onChange={(event) => {
        onInputChange?.(event.target.value)
        onFreeTextChange?.(event.target.value)
      }}
      onBlur={() => onBlurCommit?.()}
    />
  ),
}))

const service = (over: Partial<WorkOrderService> & { id: string }) =>
  ({
    tenantId: 't1',
    workOrderId: 'wo1',
    name: '',
    isDefault: false,
    description: null,
    note: null,
    status: 'IN_PROGRESS',
    tags: [],
    position: 0,
    estimatedMinutes: 0,
    workedMinutes: 0,
    billedMinutes: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...over,
  }) as WorkOrderService

const labor = (over: Partial<WorkOrderServiceLabor> & { id: string; name: string }) =>
  ({
    serviceId: 's1',
    position: 0,
    tags: [],
    billedMinutes: 60,
    rateSnapshot: '40',
    discountPercent: null,
    subtotalSnapshot: '40',
    createdAt: '2026-01-01T00:00:00Z',
    ...over,
  }) as unknown as WorkOrderServiceLabor

const part = (over: Partial<WorkOrderPart> & { id: string; nameSnapshot: string }) =>
  ({
    serviceId: 's1',
    referenceSnapshot: null,
    quantity: '1',
    unitPriceSnapshot: '10',
    saleUnitPriceSnapshot: '10',
    saleDiscountPercent: null,
    subtotalSnapshot: '10',
    tags: [],
    position: 0,
    createdAt: '2026-01-01T00:00:00Z',
    ...over,
  }) as unknown as WorkOrderPart

const principal = service({ id: 's1', isDefault: true })
const frenos = service({ id: 's2', name: 'Frenos', position: 1 })
const luces = service({ id: 's3', name: 'Luces', position: 2 })

type Data = {
  services: WorkOrderService[]
  labors?: WorkOrderServiceLabor[]
  parts?: WorkOrderPart[]
  tax?: number | null
  servicesError?: Error
}

function renderTab(data: Data, readOnly = false) {
  if (data.servicesError) vi.mocked(servicesApi.getWorkOrderServicesRequest).mockRejectedValue(data.servicesError)
  else vi.mocked(servicesApi.getWorkOrderServicesRequest).mockResolvedValue(data.services)
  vi.mocked(servicesApi.getWorkOrderLaborsRequest).mockResolvedValue(data.labors ?? [])
  vi.mocked(partsApi.getWorkOrderPartsRequest).mockResolvedValue(data.parts ?? [])
  vi.mocked(inventoryApi.getInventorySettingsRequest).mockResolvedValue({
    defaultTaxPercent: data.tax === undefined ? 21 : data.tax,
  } as never)
  return render(
    <QueryClientProvider client={queryClient}>
      <AppAlertProvider>
        <WorkOrderReadOnlyContext.Provider value={readOnly}>
          <WorkTab
            workOrderId="wo1"
            onOpenServicePanel={vi.fn()}
            onOpenLaborPanel={vi.fn()}
            onOpenPartPanel={vi.fn()}
          />
        </WorkOrderReadOnlyContext.Provider>
      </AppAlertProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  setMobileViewport(false)
  queryClient.clear()
  queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 20_000, refetchOnWindowFocus: false } })
  vi.mocked(servicesApi.updateWorkOrderLaborRequest).mockReset().mockResolvedValue({} as never)
  vi.mocked(partsApi.updateWorkOrderPartRequest).mockReset().mockResolvedValue({} as never)
  vi.mocked(servicesApi.deleteWorkOrderServiceRequest).mockReset().mockResolvedValue({ success: true })
  vi.mocked(servicesApi.createWorkOrderServiceRequest).mockReset()
  vi.mocked(servicesApi.reorderWorkOrderServicesRequest).mockReset().mockResolvedValue({} as never)
  vi.mocked(inspectionsApi.getWorkOrderInspectionsRequest).mockReset().mockResolvedValue([])
  vi.mocked(servicesApi.createWorkOrderLaborRequest).mockReset()
})

describe('WorkTab · error de carga (T-0061)', () => {
  it('un 401 al cargar no enseña el «Unauthorized» crudo del servidor sino el mensaje de sesión', async () => {
    renderTab({ services: [], servicesError: new ApiError('Unauthorized', 401, {}) })
    await screen.findByText(SESSION_EXPIRED_MESSAGE)
    expect(screen.queryByText('Unauthorized')).toBeNull()
  })
})

describe('WorkTab · vista plana frente a agrupada', () => {
  it('con un servicio: tarjeta única no plegable, sin estado ni chevron', async () => {
    renderTab({ services: [principal], labors: [labor({ id: 'l1', name: 'Cambio de aceite' })] })
    await screen.findByText('Cambio de aceite')

    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Estado:/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Contraer servicio|Expandir servicio/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Acciones del servicio' })).toBeInTheDocument()
    // Título opcional en gris (placeholder), editable en línea.
    expect(screen.getByPlaceholderText('Título del trabajo (opcional)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Iniciar fichaje' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Añadir otro servicio/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Añadir M.O.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Añadir material' })).toBeInTheDocument()
    // Sin buscador (solo con 2 o más servicios).
    expect(screen.queryByPlaceholderText('Buscar servicios...')).toBeNull()
  })

  it('con dos servicios: tarjetas con estado, sin enlace «Añadir otro servicio»', async () => {
    renderTab({ services: [frenos, principal] })
    await screen.findByPlaceholderText('Servicio principal')

    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /^Estado:/ })).toHaveLength(2)
    expect(screen.queryByPlaceholderText('Título del trabajo (opcional)')).toBeNull()
    expect(screen.queryByRole('button', { name: /Añadir otro servicio/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Iniciar fichaje' })).toHaveLength(2)
    expect(screen.getByPlaceholderText('Buscar servicios...')).toBeInTheDocument()
  })

  it('el principal va primero aunque llegue después, y sin nombre invita a nombrarlo', async () => {
    renderTab({ services: [frenos, principal] })
    await screen.findByPlaceholderText('Servicio principal')
    const [first, second] = screen.getAllByRole('article')
    expect(within(first).getByPlaceholderText('Servicio principal')).toHaveValue('')
    expect(within(second).getByDisplayValue('Frenos')).toBeInTheDocument()
  })

  it('el principal con nombre muestra su nombre', async () => {
    renderTab({ services: [{ ...principal, name: 'Revisión' }, frenos] })
    expect(await screen.findByDisplayValue('Revisión')).toHaveAttribute('aria-label', 'Nombre del servicio')
  })

  it('la M.O. nueva nace como «Mano de obra» con un solo servicio', async () => {
    renderTab({ services: [principal] })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Añadir M.O.' }))
    expect(await screen.findByDisplayValue('Mano de obra')).toBeInTheDocument()
    // Sin tiempo no se guarda: sigue como borrador con aviso.
    expect(servicesApi.createWorkOrderLaborRequest).not.toHaveBeenCalled()
    expect(screen.getByText('Falta el tiempo')).toBeInTheDocument()
  })
})

describe('WorkTab · General de la OT', () => {
  const generalLabor = labor({ id: 'lg', name: 'Diagnosis general', serviceId: null })
  const generalPart = part({ id: 'pg', nameSnapshot: 'Líquido limpiaparabrisas', serviceId: null })

  it('con un servicio no existe y sus líneas sin servicio no se muestran', async () => {
    renderTab({
      services: [principal],
      labors: [generalLabor, labor({ id: 'l1', name: 'Cambio de aceite' })],
      parts: [generalPart],
    })
    await screen.findByText('Cambio de aceite')
    expect(screen.queryByRole('region', { name: 'General de la OT' })).toBeNull()
    expect(screen.queryByText('General de la OT')).toBeNull()
    expect(screen.queryByText('Diagnosis general')).toBeNull()
  })

  it('con dos o más servicios muestra sus líneas con serviceId null, sin fichajes', async () => {
    renderTab({
      services: [principal, frenos],
      labors: [generalLabor, labor({ id: 'l1', name: 'Cambio de aceite' })],
      parts: [generalPart],
    })
    const general = await screen.findByRole('region', { name: 'General de la OT' })
    expect(within(general).getByText('Diagnosis general')).toBeInTheDocument()
    expect(within(general).getByDisplayValue('Líquido limpiaparabrisas')).toBeInTheDocument()
    expect(within(general).queryByText('Cambio de aceite')).toBeNull()
    expect(within(general).queryByRole('button', { name: /fichaje/i })).toBeNull()
    expect(within(general).queryByRole('button', { name: /^Estado:/ })).toBeNull()
    // Va al final, tras las tarjetas.
    const last = screen.getAllByRole('article').at(-1)!
    expect(last.compareDocumentPosition(general) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('con dos o más servicios aparece aunque esté vacía', async () => {
    renderTab({ services: [principal, frenos] })
    expect(await screen.findByRole('region', { name: 'General de la OT' })).toBeInTheDocument()
  })
})

describe('WorkTab · totales de la OT', () => {
  it('suman todas las líneas, también las de General (neto 80, IVA 16,80, total 96,80)', async () => {
    renderTab({
      services: [principal, frenos],
      labors: [
        labor({ id: 'l1', name: 'A', billedMinutes: 60, subtotalSnapshot: '40' }),
        labor({ id: 'lg', name: 'B', serviceId: null, billedMinutes: 30, subtotalSnapshot: '20' }),
      ],
      parts: [part({ id: 'p2', nameSnapshot: 'C', serviceId: 's2', quantity: '2', subtotalSnapshot: '20' })],
    })
    const totals = (await screen.findByText('Total OT')).closest('dl')!
    await waitFor(() => expect(totals.textContent).toMatch(/80,00/))
    expect(totals.textContent).toMatch(/16,80/)
    expect(totals.textContent).toMatch(/96,80/)
  })
})

describe('WorkTab · líneas incompletas', () => {
  it('M.O. sin tiempo o sin tarifa, y material sin cantidad o sin precio, con el texto compuesto', async () => {
    renderTab({
      services: [principal],
      labors: [
        labor({ id: 'l1', name: 'Sin tiempo', billedMinutes: null, subtotalSnapshot: null }),
        labor({ id: 'l2', name: 'Sin tarifa', rateSnapshot: null, subtotalSnapshot: null }),
        labor({ id: 'l3', name: 'Sin nada', billedMinutes: null, rateSnapshot: null, subtotalSnapshot: null }),
        labor({ id: 'l4', name: 'Completa' }),
      ],
      parts: [
        part({ id: 'p1', nameSnapshot: 'Sin cantidad', quantity: '0', subtotalSnapshot: null }),
        part({
          id: 'p2',
          nameSnapshot: 'Sin precio',
          unitPriceSnapshot: null,
          saleUnitPriceSnapshot: null,
          subtotalSnapshot: null,
        }),
        part({ id: 'p3', nameSnapshot: 'Completo' }),
      ],
    })
    await screen.findByText('Sin tiempo')
    const rowOf = async (name: string) =>
      (screen.queryByText(name) ?? screen.getByDisplayValue(name)).closest('tr')!

    expect(within(await rowOf('Sin tiempo')).getByText('Falta tiempo')).toBeInTheDocument()
    expect(within(await rowOf('Sin tarifa')).getByText('Falta precio')).toBeInTheDocument()
    expect(within(await rowOf('Sin nada')).getByText('Falta tiempo y precio')).toBeInTheDocument()
    expect(within(await rowOf('Sin cantidad')).getByText('Falta cantidad')).toBeInTheDocument()
    expect(within(await rowOf('Sin precio')).getByText('Falta precio')).toBeInTheDocument()
    expect((await rowOf('Sin tiempo')).className).toMatch(/bg-warning/)
    // Las completas, sin aviso.
    expect(within(await rowOf('Completa')).queryByText(/^Falta/)).toBeNull()
    expect(within(await rowOf('Completo')).queryByText(/^Falta/)).toBeNull()
    expect((await rowOf('Completa')).className).not.toMatch(/bg-warning/)
  })

  it('sin impuesto por defecto toda línea avisa «Falta impuesto»', async () => {
    renderTab({
      services: [principal],
      tax: null,
      labors: [labor({ id: 'l1', name: 'Completa' }), labor({ id: 'l2', name: 'Sin tarifa', rateSnapshot: null })],
      parts: [part({ id: 'p1', nameSnapshot: 'Completo' })],
    })
    await screen.findAllByText('Falta impuesto')
    const completa = (await screen.findByText('Completa')).closest('tr')!
    expect(within(completa).getByText('Falta impuesto')).toBeInTheDocument()
    const sinTarifa = screen.getByText('Sin tarifa').closest('tr')!
    expect(within(sinTarifa).getByText('Falta precio y impuesto')).toBeInTheDocument()
    expect(within(screen.getByDisplayValue('Completo').closest('tr')!).getByText('Falta impuesto')).toBeInTheDocument()
  })

  it('con impuesto, una línea de precio 0 explícito no avisa', async () => {
    renderTab({
      services: [principal],
      parts: [part({ id: 'p1', nameSnapshot: 'Regalo', unitPriceSnapshot: '0', saleUnitPriceSnapshot: '0', subtotalSnapshot: '0' })],
    })
    const row = (await screen.findByDisplayValue('Regalo')).closest('tr')!
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(within(row).queryByText(/^Falta/)).toBeNull()
  })
})

describe('WorkTab · Mover a…', () => {
  const data: Data = {
    services: [principal, frenos],
    labors: [labor({ id: 'l1', name: 'Cambio de aceite' })],
    parts: [part({ id: 'p1', nameSnapshot: 'Filtro de aceite' })],
  }

  async function openLineMenu(rowName: string) {
    const user = userEvent.setup()
    const row = (await screen.findByText(rowName).catch(() => screen.findByDisplayValue(rowName))).closest('tr')!
    await user.click(within(row).getByRole('button', { name: 'Acciones de la línea' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Mover a…' }))
    return user
  }

  // Radix no siempre entrega el clic de userEvent a los ítems de un submenú en jsdom: se pulsa con fireEvent.
  const pick = async (name: string) => fireEvent.click(await screen.findByRole('menuitem', { name }))

  it('el destino no incluye el grupo actual y ofrece el resto y General', async () => {
    renderTab(data)
    await openLineMenu('Cambio de aceite')
    expect(await screen.findByRole('menuitem', { name: 'Frenos' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'General de la OT' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Servicio principal' })).toBeNull()
  })

  it('una M.O. se mueve a otro servicio con su serviceId', async () => {
    renderTab(data)
    await openLineMenu('Cambio de aceite')
    await pick('Frenos')
    await waitFor(() => expect(servicesApi.updateWorkOrderLaborRequest).toHaveBeenCalled())
    expect(servicesApi.updateWorkOrderLaborRequest).toHaveBeenCalledWith('wo1', 'l1', { serviceId: 's2' })
  })

  it('una M.O. se mueve a General con serviceId null', async () => {
    renderTab(data)
    await openLineMenu('Cambio de aceite')
    await pick('General de la OT')
    await waitFor(() => expect(servicesApi.updateWorkOrderLaborRequest).toHaveBeenCalled())
    expect(servicesApi.updateWorkOrderLaborRequest).toHaveBeenCalledWith('wo1', 'l1', { serviceId: null })
  })

  it('un material se mueve a otro servicio y se suelta de su M.O.', async () => {
    renderTab(data)
    await openLineMenu('Filtro de aceite')
    await pick('Frenos')
    await waitFor(() => expect(partsApi.updateWorkOrderPartRequest).toHaveBeenCalled())
    expect(partsApi.updateWorkOrderPartRequest).toHaveBeenCalledWith('wo1', 'p1', {
      serviceId: 's2',
      laborId: null,
    })
  })

  it('un material se mueve a General con serviceId null', async () => {
    renderTab(data)
    await openLineMenu('Filtro de aceite')
    await pick('General de la OT')
    await waitFor(() => expect(partsApi.updateWorkOrderPartRequest).toHaveBeenCalled())
    expect(partsApi.updateWorkOrderPartRequest).toHaveBeenCalledWith('wo1', 'p1', {
      serviceId: null,
      laborId: null,
    })
  })

  it('desde General se puede mover a un servicio y General no se ofrece como destino', async () => {
    renderTab({ ...data, labors: [labor({ id: 'lg', name: 'Diagnosis', serviceId: null })], parts: [] })
    await openLineMenu('Diagnosis')
    expect(screen.queryByRole('menuitem', { name: 'General de la OT' })).toBeNull()
    await pick('Servicio principal')
    await waitFor(() => expect(servicesApi.updateWorkOrderLaborRequest).toHaveBeenCalled())
    expect(servicesApi.updateWorkOrderLaborRequest).toHaveBeenCalledWith('wo1', 'lg', { serviceId: 's1' })
  })

  it('no aparece en la vista plana', async () => {
    renderTab({ services: [principal], labors: data.labors, parts: data.parts })
    await screen.findByText('Cambio de aceite')
    expect(screen.queryByRole('button', { name: 'Acciones de la línea' })).toBeNull()
    expect(screen.queryByText('Mover a…')).toBeNull()
  })

  it('no aparece en una OT facturada (agrupada)', async () => {
    renderTab(data, true)
    await screen.findByText('Cambio de aceite')
    expect(screen.queryByRole('button', { name: 'Acciones de la línea' })).toBeNull()
    expect(screen.queryByText('Mover a…')).toBeNull()
  })
})

describe('WorkTab · eliminar servicio con destino', () => {
  async function openDelete(serviceName: string) {
    const user = userEvent.setup()
    const card = (await screen.findByDisplayValue(serviceName)).closest('article')!
    await user.click(within(card).getByRole('button', { name: 'Acciones del servicio' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Eliminar…' }))
    return user
  }

  it('con 3 servicios se elige General y se envía moveLinesTo=general', async () => {
    renderTab({ services: [principal, frenos, luces] })
    const user = await openDelete('Frenos')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByRole('radio')).toHaveLength(2)
    expect(within(dialog).getByRole('radio', { name: /Servicio principal/ })).toBeChecked()
    await user.click(within(dialog).getByRole('radio', { name: /General de la OT/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar servicio' }))
    await waitFor(() => expect(servicesApi.deleteWorkOrderServiceRequest).toHaveBeenCalled())
    expect(servicesApi.deleteWorkOrderServiceRequest).toHaveBeenCalledWith('wo1', 's2', 'general')
  })

  it('con 3 servicios, por defecto las líneas van al principal (default)', async () => {
    renderTab({ services: [principal, frenos, luces] })
    const user = await openDelete('Luces')
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar servicio' }))
    await waitFor(() => expect(servicesApi.deleteWorkOrderServiceRequest).toHaveBeenCalled())
    expect(servicesApi.deleteWorkOrderServiceRequest).toHaveBeenCalledWith('wo1', 's3', 'default')
  })

  it('con 2 servicios no hay elección: siempre default', async () => {
    renderTab({ services: [principal, frenos] })
    const user = await openDelete('Frenos')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryAllByRole('radio')).toHaveLength(0)
    expect(within(dialog).getByText('Las líneas pasan al servicio principal.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar servicio' }))
    await waitFor(() => expect(servicesApi.deleteWorkOrderServiceRequest).toHaveBeenCalled())
    expect(servicesApi.deleteWorkOrderServiceRequest).toHaveBeenCalledWith('wo1', 's2', 'default')
  })

  it('el principal no ofrece «Eliminar…» pero sí Editar y Guardar plantilla', async () => {
    renderTab({ services: [principal, frenos] })
    const user = userEvent.setup()
    const card = (await screen.findByPlaceholderText('Servicio principal')).closest('article')!
    await user.click(within(card).getByRole('button', { name: 'Acciones del servicio' }))
    expect(await screen.findByRole('menuitem', { name: 'Mostrar en panel' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Guardar plantilla' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /Eliminar/ })).toBeNull()
  })
})

describe('WorkTab · OT facturada (solo lectura)', () => {
  const lines = {
    labors: [
      labor({ id: 'l1', name: 'Cambio de aceite' }),
      labor({ id: 'lg', name: 'Diagnosis', serviceId: null }),
    ],
    parts: [
      part({ id: 'p1', nameSnapshot: 'Filtro de aceite' }),
      part({ id: 'pg', nameSnapshot: 'Líquido', serviceId: null }),
    ],
  }
  const FORBIDDEN = /Añadir|Nuevo|Eliminar|Reordenar|Acciones|Estado|Quitar|Iniciar|Editar|Mover|Guardar/

  function expectNoEditableControls() {
    const textboxes = screen
      .queryAllByRole('textbox')
      .filter((el) => (el as HTMLInputElement).placeholder !== 'Buscar servicios...')
    expect(textboxes).toHaveLength(0)
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0)
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
    const names = screen.queryAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '')
    for (const name of names) expect(name).not.toMatch(FORBIDDEN)
  }

  it('servicio único: todo es texto, sin ⋮, sin «Nuevo servicio»', async () => {
    renderTab({ services: [{ ...principal, name: 'Revisión', note: 'Avisar al cliente' }], ...lines }, true)
    await screen.findByText('Cambio de aceite')
    expect(screen.getByText('Revisión')).toBeInTheDocument()
    expect(screen.getByText('Avisar al cliente')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nuevo servicio/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Acciones del servicio' })).toBeNull()
    expectNoEditableControls()
  })

  it('vista agrupada y General: todo es texto, sin «Nuevo servicio»', async () => {
    renderTab({ services: [principal, frenos], ...lines }, true)
    await screen.findByText('Cambio de aceite')
    const general = await screen.findByRole('region', { name: 'General de la OT' })
    expect(within(general).getByText('Diagnosis')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nuevo servicio/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Añadir inspección' })).toBeNull()
    expect(within(general).queryAllByRole('textbox')).toHaveLength(0)
    expect(within(general).queryAllByRole('spinbutton')).toHaveLength(0)
    expect(within(general).queryAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)
      .filter((name) => FORBIDDEN.test(name ?? ''))).toEqual([])
    expectNoEditableControls()
  })
})

describe('WorkTab · líneas nuevas sin precio quedan con precio null (no 0)', () => {
  it('material nuevo de escritorio sin precio se crea con unitPrice y salePrice null', async () => {
    vi.mocked(partsApi.createWorkOrderPartRequest).mockReset().mockResolvedValue({ id: 'p-new' } as never)
    renderTab({ services: [principal] })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Añadir material' }))
    const name = await screen.findByLabelText('Nombre del material')
    fireEvent.change(name, { target: { value: 'Pastillas' } })
    fireEvent.blur(name)
    await waitFor(() => expect(partsApi.createWorkOrderPartRequest).toHaveBeenCalled())
    const payload = vi.mocked(partsApi.createWorkOrderPartRequest).mock.calls[0][1]
    expect(payload).toMatchObject({
      serviceId: 's1',
      nameSnapshot: 'Pastillas',
      unitPriceSnapshot: null,
      saleUnitPriceSnapshot: null,
    })
    expect(payload.unitPriceSnapshot).not.toBe('0')
  })

  it('M.O. nueva de escritorio con la tarifa vacía se crea con rateSnapshot null', async () => {
    vi.mocked(servicesApi.createWorkOrderLaborRequest).mockResolvedValue({ id: 'l-new' } as never)
    renderTab({ services: [principal] })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Añadir M.O.' }))
    const hours = await screen.findByPlaceholderText('h')
    const row = hours.closest('tr')!
    const rate = within(row).getByDisplayValue('40')
    expect(rate).toHaveValue(40) // tarifa por defecto del taller
    fireEvent.change(rate, { target: { value: '' } })
    fireEvent.change(hours, { target: { value: '1' } })
    fireEvent.blur(hours)
    await waitFor(() => expect(servicesApi.createWorkOrderLaborRequest).toHaveBeenCalled())
    const payload = vi.mocked(servicesApi.createWorkOrderLaborRequest).mock.calls[0][1]
    expect(payload).toMatchObject({ serviceId: 's1', billedMinutes: 60, rateSnapshot: null })
  })
})

const inspection = (serviceId: string) =>
  ({
    id: 'i1',
    nameSnapshot: 'Inspección pre-ITV',
    status: 'IN_PROGRESS',
    totalItems: 10,
    missingCount: 4,
    linkedServices: [{ id: serviceId }],
  }) as never

const precedes = (a: HTMLElement, b: HTMLElement) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('WorkTab · barra superior', () => {
  it('«Nuevo servicio» está siempre, también con un solo servicio', async () => {
    renderTab({ services: [principal] })
    expect(await screen.findByRole('button', { name: /Nuevo servicio/ })).toBeInTheDocument()
  })

  it('el buscador solo aparece con 2 o más servicios', async () => {
    const { unmount } = renderTab({ services: [principal] })
    await screen.findByRole('button', { name: /Nuevo servicio/ })
    expect(screen.queryByPlaceholderText('Buscar servicios...')).toBeNull()
    unmount()
    queryClient.clear()
    renderTab({ services: [principal, frenos] })
    expect(await screen.findByPlaceholderText('Buscar servicios...')).toBeInTheDocument()
  })

  it('los totales van dentro de la barra superior, en una segunda línea tras el «Nuevo servicio»', async () => {
    renderTab({
      services: [principal, frenos],
      labors: [labor({ id: 'l1', name: 'A' })],
    })
    const add = await screen.findByRole('button', { name: /Nuevo servicio/ })
    const totals = (await screen.findByText('Total OT')).closest('dl')!
    const bar = add.closest('div.rounded-xl')!
    expect(bar.contains(totals)).toBe(true)
    expect(precedes(add, totals)).toBe(true)
    expect(bar.className).not.toMatch(/sticky/)
    expect(totals.closest('.sticky')).toBeNull()
  })

  it('con un solo servicio los totales también van en la barra', async () => {
    renderTab({ services: [principal], labors: [labor({ id: 'l1', name: 'A' })] })
    const add = await screen.findByRole('button', { name: /Nuevo servicio/ })
    const totals = await screen.findByText('Total OT')
    expect(add.closest('div.rounded-xl')!.contains(totals)).toBe(true)
  })

  it('facturada: sin «Nuevo servicio» pero con totales', async () => {
    renderTab({ services: [principal, frenos], labors: [labor({ id: 'l1', name: 'A' })] }, true)
    expect(await screen.findByText('Total OT')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nuevo servicio/ })).toBeNull()
  })
})

describe('WorkTab · orden de las secciones de la tarjeta', () => {
  const lines = {
    labors: [labor({ id: 'l1', name: 'Cambio de aceite' })],
    parts: [part({ id: 'p1', nameSnapshot: 'Filtro de aceite' })],
  }
  const sections = async () => ({
    fichajes: await screen.findByRole('button', { name: 'Iniciar fichaje' }),
    inspecciones: await screen.findByText(/^Inspecciones/),
    material: screen.getByRole('button', { name: 'Añadir material' }),
    mo: screen.getByRole('button', { name: 'Añadir M.O.' }),
    nota: screen.getByRole('button', { name: 'Añadir nota' }),
  })

  it('sin inspección vinculada: fichajes, material, M.O., inspecciones, nota', async () => {
    renderTab({ services: [principal], ...lines })
    await screen.findByText('Cambio de aceite')
    const s = await sections()
    expect(precedes(s.fichajes, s.material)).toBe(true)
    expect(precedes(s.material, s.mo)).toBe(true)
    expect(precedes(s.mo, s.inspecciones)).toBe(true)
    expect(precedes(s.inspecciones, s.nota)).toBe(true)
  })

  it('con inspección vinculada: fichajes, inspecciones, material, M.O., nota', async () => {
    vi.mocked(inspectionsApi.getWorkOrderInspectionsRequest).mockResolvedValue([inspection('s1')])
    renderTab({ services: [principal], ...lines })
    await screen.findByText('Inspección pre-ITV')
    const s = await sections()
    expect(s.inspecciones.textContent).toBe('Inspecciones (1)')
    expect(precedes(s.fichajes, s.inspecciones)).toBe(true)
    expect(precedes(s.inspecciones, s.material)).toBe(true)
    expect(precedes(s.material, s.mo)).toBe(true)
    expect(precedes(s.mo, s.nota)).toBe(true)
  })

  it('una inspección vinculada a otro servicio no cambia el orden de este', async () => {
    vi.mocked(inspectionsApi.getWorkOrderInspectionsRequest).mockResolvedValue([inspection('s2')])
    renderTab({ services: [principal, frenos], ...lines })
    await screen.findByText('Cambio de aceite')
    const principalCard = screen.getAllByRole('article')[0]
    await within(principalCard).findByText(/^Inspecciones/)
    const insp = within(principalCard).getByText(/^Inspecciones/)
    expect(precedes(within(principalCard).getByRole('button', { name: 'Añadir M.O.' }), insp)).toBe(true)
  })

  it('General: material antes que M.O., sin inspecciones ni nota', async () => {
    renderTab({ services: [principal, frenos] })
    const general = await screen.findByRole('region', { name: 'General de la OT' })
    expect(
      precedes(
        within(general).getByRole('button', { name: 'Añadir material' }),
        within(general).getByRole('button', { name: 'Añadir M.O.' }),
      ),
    ).toBe(true)
    expect(within(general).queryByText(/^Inspecciones/)).toBeNull()
    expect(within(general).queryByRole('button', { name: 'Añadir nota' })).toBeNull()
  })
})

describe('WorkTab · «Añadir inspección»', () => {
  it('botón con aria-label y texto visible solo desde md', async () => {
    renderTab({ services: [principal] })
    const button = await screen.findByRole('button', { name: 'Añadir inspección' })
    expect(button.querySelector('svg')).not.toBeNull()
    const text = within(button).getByText('Añadir inspección')
    expect(text.className).toMatch(/\bhidden\b/)
    expect(text.className).toMatch(/md:inline/)
  })

  it('facturada: no se puede añadir', async () => {
    renderTab({ services: [principal] }, true)
    await screen.findByText('Total OT')
    expect(screen.queryByRole('button', { name: 'Añadir inspección' })).toBeNull()
  })
})

describe('WorkTab · «Reordenar servicios…»', () => {
  // El principal tiene la posición más alta a propósito: el diálogo debe enviarlo primero igualmente.
  const late = { ...principal, position: 9 }
  const withThree = [late, { ...frenos, position: 2 }, { ...luces, position: 1 }]

  async function openMenu(card: HTMLElement) {
    const user = userEvent.setup()
    await user.click(within(card).getByRole('button', { name: 'Acciones del servicio' }))
    return user
  }

  it('no se ofrece con un servicio', async () => {
    renderTab({ services: [principal] })
    await openMenu((await screen.findAllByRole('article'))[0])
    await screen.findByRole('menuitem', { name: 'Mostrar en panel' })
    expect(screen.queryByRole('menuitem', { name: /Reordenar servicios/ })).toBeNull()
  })

  it('no se ofrece con dos servicios', async () => {
    renderTab({ services: [principal, frenos] })
    await openMenu((await screen.findAllByRole('article'))[0])
    await screen.findByRole('menuitem', { name: 'Mostrar en panel' })
    expect(screen.queryByRole('menuitem', { name: /Reordenar servicios/ })).toBeNull()
  })

  it('con 3 servicios abre el diálogo con el principal fijo arriba y guarda con el principal primero', async () => {
    renderTab({ services: withThree })
    await screen.findByPlaceholderText('Servicio principal')
    const user = await openMenu(screen.getAllByRole('article')[1])
    await user.click(await screen.findByRole('menuitem', { name: 'Reordenar servicios…' }))
    const dialog = await screen.findByRole('dialog')
    const rows = within(dialog).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0].textContent).toContain('Servicio principal')
    expect(rows[0].textContent).toContain('Siempre primero')
    expect(within(dialog).queryByRole('button', { name: 'Reordenar Servicio principal' })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Reordenar Frenos' })).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(servicesApi.reorderWorkOrderServicesRequest).toHaveBeenCalled())
    expect(servicesApi.reorderWorkOrderServicesRequest).toHaveBeenCalledWith('wo1', {
      orderedIds: ['s1', 's3', 's2'],
    })
  })

  it('facturada: no hay ⋮ ni reordenar', async () => {
    renderTab({ services: withThree }, true)
    await screen.findByText('Total OT')
    expect(screen.queryByRole('button', { name: 'Acciones del servicio' })).toBeNull()
  })
})

describe('WorkTab · fila final de la tabla (botón de añadir + total)', () => {
  const lines = {
    labors: [labor({ id: 'l1', name: 'Cambio de aceite' })],
    parts: [part({ id: 'p1', nameSnapshot: 'Filtro de aceite' })],
  }

  afterEach(() => setMobileViewport(false))

  it('escritorio: «Añadir M.O.» y «Añadir material» comparten fila con el total, sin fila de añadir aparte', async () => {
    renderTab({ services: [principal], ...lines })
    await screen.findByText('Cambio de aceite')
    for (const name of ['Añadir M.O.', 'Añadir material']) {
      const buttons = screen.getAllByRole('button', { name })
      expect(buttons).toHaveLength(1)
      const row = buttons[0].closest('tr')!
      expect(row.textContent).toMatch(/Total/)
      // Es la última fila de la tabla y no hay otra fila con solo el botón.
      expect(row.parentElement!.lastElementChild).toBe(row)
      const table = row.closest('table')!
      const onlyButtonRows = Array.from(table.querySelectorAll('tr')).filter(
        (tr) => tr.textContent?.trim() === name,
      )
      expect(onlyButtonRows).toHaveLength(0)
    }
  })

  it('móvil: botón corto «M.O.» / «Material» con icono y el total en la misma fila, sin botón aparte', async () => {
    setMobileViewport(true)
    renderTab({ services: [principal], ...lines })
    await screen.findByText('Cambio de aceite')
    for (const [name, compact] of [
      ['Añadir M.O.', 'M.O.'],
      ['Añadir material', 'Material'],
    ]) {
      const buttons = screen.getAllByRole('button', { name })
      expect(buttons).toHaveLength(1)
      expect(buttons[0].textContent?.trim()).toBe(compact)
      expect(buttons[0].querySelector('svg')).not.toBeNull()
      const row = buttons[0].parentElement!
      expect(within(row).getByRole('button', { name: 'Ver desglose de importes' })).toBeInTheDocument()
      expect(buttons[0].className).not.toMatch(/w-full/)
    }
  })

  it('facturada con líneas: sin botón de añadir pero con el total', async () => {
    renderTab({ services: [principal], ...lines }, true)
    await screen.findByText('Cambio de aceite')
    expect(screen.queryByRole('button', { name: /^Añadir/ })).toBeNull()
    expect(screen.getAllByText(/^Total$/).length).toBeGreaterThan(0)
  })
})

describe('WorkTab · sección vacía: cabecera con título y botón', () => {
  afterEach(() => setMobileViewport(false))

  it('escritorio: título y botón en la misma caja, sin tabla ni cabeceras de columna', async () => {
    renderTab({ services: [principal] })
    for (const [title, name] of [
      ['M.O.', 'Añadir M.O.'],
      ['Material', 'Añadir material'],
    ]) {
      const add = await screen.findByRole('button', { name })
      const box = add.parentElement!
      expect(within(box).getByText(title, { selector: 'p' })).toBeInTheDocument()
      expect(add.textContent).toContain(name)
      expect(box.className).toMatch(/rounded-xl/)
      expect(box.closest('table')).toBeNull()
    }
    expect(screen.queryAllByRole('columnheader')).toHaveLength(0)
  })

  it('móvil: el botón dice «M.O.» / «Material» y conserva el nombre accesible', async () => {
    setMobileViewport(true)
    renderTab({ services: [principal] })
    const mo = await screen.findByRole('button', { name: 'Añadir M.O.' })
    expect(mo.textContent?.trim()).toBe('M.O.')
    expect(mo.querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Añadir material' }).textContent?.trim()).toBe('Material')
  })

  it('facturada: la cabecera se muestra sin botón', async () => {
    renderTab({ services: [principal] }, true)
    await screen.findByText('Total OT')
    expect(screen.getByText('M.O.', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText('Material', { selector: 'p' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Añadir (M\.O\.|material)/ })).toBeNull()
  })

  it('pasa a tabla en cuanto hay una línea', async () => {
    renderTab({ services: [principal], labors: [labor({ id: 'l1', name: 'A' })] })
    await screen.findByText('A')
    expect(screen.getAllByRole('columnheader').length).toBeGreaterThan(0)
  })
})

describe('WorkTab · valores con unidad', () => {
  it('M.O.: «€/h» en la tarifa y «%» en el descuento; el nombre de columna es «Dto.»', async () => {
    renderTab({ services: [principal], labors: [labor({ id: 'l1', name: 'Cambio de aceite', discountPercent: '10' })] })
    const row = (await screen.findByText('Cambio de aceite')).closest('tr')!
    const rate = within(row).getByDisplayValue('40')
    expect(rate.parentElement!.textContent).toContain('€/h')
    const discount = within(row).getByDisplayValue('10')
    expect(discount.parentElement!.textContent).toContain('%')
    const table = row.closest('table')!
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent?.trim())
    expect(headers).toContain('Dto.')
    expect(headers).not.toContain('Dto. %')
  })

  it('material: «€» en el precio y «%» en el descuento', async () => {
    renderTab({ services: [principal], parts: [part({ id: 'p1', nameSnapshot: 'Filtro de aceite', saleDiscountPercent: '5' })] })
    const row = (await screen.findByDisplayValue('Filtro de aceite')).closest('tr')!
    const price = within(row).getByDisplayValue('10')
    expect(price.parentElement!.textContent).toContain('€')
    expect(price.parentElement!.textContent).not.toContain('€/h')
    expect(within(row).getByDisplayValue('5').parentElement!.textContent).toContain('%')
    const headers = within(row.closest('table')!).getAllByRole('columnheader').map((h) => h.textContent?.trim())
    expect(headers).toContain('Dto.')
  })

  it('el valor guardado no incluye la unidad (solo se muestra)', async () => {
    renderTab({ services: [principal], labors: [labor({ id: 'l1', name: 'Cambio de aceite' })] })
    const row = (await screen.findByText('Cambio de aceite')).closest('tr')!
    const rate = within(row).getByDisplayValue('40') as HTMLInputElement
    fireEvent.blur(rate)
    expect(rate.value).toBe('40')
  })
})

describe('WorkTab · barra superior con «Total OT»', () => {
  afterEach(() => setMobileViewport(false))

  it('con un solo servicio: «Nuevo servicio» a la derecha, con el hueco del buscador reservado', async () => {
    renderTab({ services: [principal], labors: [labor({ id: 'l1', name: 'A' })] })
    await screen.findByText('Total OT')
    const add = screen.getByRole('button', { name: /Nuevo servicio/ })
    const row = add.parentElement!
    expect(screen.queryByPlaceholderText('Buscar servicios...')).toBeNull()
    expect(row.firstElementChild).not.toBe(add)
    expect(row.firstElementChild!.className).toMatch(/flex-1/)
    expect(row.firstElementChild!.childElementCount).toBe(0)
    expect(row.lastElementChild).toBe(add)
    expect(await screen.findByText('Total OT')).toBeInTheDocument()
  })

  it('con varios servicios el buscador ocupa ese hueco', async () => {
    renderTab({ services: [principal, frenos] })
    const search = await screen.findByPlaceholderText('Buscar servicios...')
    const add = screen.getByRole('button', { name: /Nuevo servicio/ })
    expect(add.parentElement!.contains(search)).toBe(true)
    expect(add.parentElement!.lastElementChild).toBe(add)
  })

  it('escritorio: «Total OT» con neto, IVA y total', async () => {
    renderTab({ services: [principal], labors: [labor({ id: 'l1', name: 'A' })] })
    const totals = (await screen.findByText('Total OT')).closest('dl')!
    expect(within(totals).getByText('Neto')).toBeInTheDocument()
    expect(within(totals).getByText('IVA')).toBeInTheDocument()
  })

  it('móvil: «Total OT» es una línea compacta con el desglose al pulsarla', async () => {
    setMobileViewport(true)
    renderTab({ services: [principal], labors: [labor({ id: 'l1', name: 'A' })] })
    const buttons = await screen.findAllByRole('button', { name: 'Ver desglose de importes' })
    expect(buttons.some((b) => /Total OT/.test(b.textContent ?? ''))).toBe(true)
    expect(screen.queryByText('Totales de la OT')).toBeNull()
  })
})
