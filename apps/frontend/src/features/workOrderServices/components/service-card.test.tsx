// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { WorkOrderReadOnlyContext } from '@/features/workOrders/model/work-order-read-only-context'
import type { WorkOrderService, WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { ServiceCard } from './service-card'

const labor = {
  id: 'l1',
  name: 'Cambio de aceite',
  tags: [],
  position: 0,
  billedMinutes: 60,
  rateSnapshot: '40',
  discountPercent: null,
  subtotalSnapshot: '40',
  createdAt: '2026-01-01T00:00:00Z',
} as unknown as WorkOrderServiceLabor

vi.mock('@/features/auth/model/auth-store', () => ({
  useAuth: () => ({ user: { role: 'ADMIN', userId: 'u1' } }),
}))
vi.mock('@/features/settings/hooks/use-labor-defaults', () => ({ useDefaultLaborRate: () => '40' }))
vi.mock('@/features/workOrderServices/api/work-order-services-api', () => ({
  getWorkOrderServiceLaborsRequest: vi.fn(async () => [labor]),
  createWorkOrderServiceLaborRequest: vi.fn(),
  deleteWorkOrderServiceLaborRequest: vi.fn(),
  reorderWorkOrderServiceLaborsRequest: vi.fn(),
  updateWorkOrderServiceLaborRequest: vi.fn(),
  updateWorkOrderServiceRequest: vi.fn(),
}))
vi.mock('@/features/workOrderParts/api/work-order-parts-api', () => ({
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
vi.mock('@/features/workOrderInspections/components/apply-inspection-template-dialog', () => ({
  ApplyInspectionTemplateDialog: () => null,
}))
vi.mock('@/features/timeEntries/components/start-timer-modal', () => ({ StartTimerModal: () => null }))
vi.mock('@/features/timeEntries/components/admin-create-entry-dialog', () => ({
  AdminCreateEntryDialog: () => null,
}))
vi.mock('@/features/workOrderServices/components/material-lookup-input', () => ({
  MaterialLookupInput: ({ value }: { value: string }) => <input defaultValue={value} />,
}))

const service = {
  id: 's1',
  name: 'Mantenimiento anual',
  note: 'Revisar frenos',
  status: 'IN_PROGRESS',
  tags: [],
  workedMinutes: 0,
  estimatedMinutes: 0,
} as unknown as WorkOrderService

const part = {
  id: 'p1',
  serviceId: 's1',
  nameSnapshot: 'Filtro de aceite',
  referenceSnapshot: 'F-100',
  quantity: '1',
  unitPriceSnapshot: '10',
  saleUnitPriceSnapshot: '10',
  saleDiscountPercent: null,
  subtotalSnapshot: '10',
  tags: [],
  position: 0,
  createdAt: '2026-01-01T00:00:00Z',
} as unknown as WorkOrderPart

function renderCard(readOnly: boolean) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppAlertProvider>
        <WorkOrderReadOnlyContext.Provider value={readOnly}>
          <ServiceCard
            workOrderId="wo1"
            service={service}
            parts={[part]}
            defaultExpanded
            onEditService={vi.fn()}
            onDeleteService={vi.fn()}
            onEditLabor={vi.fn()}
            onEditPart={vi.fn()}
            onCreatePart={vi.fn()}
            taxPercent={21}
          />
        </WorkOrderReadOnlyContext.Provider>
      </AppAlertProvider>
    </QueryClientProvider>,
  )
}

describe('ServiceCard', () => {
  it('editable: ofrece acciones y campos en línea', async () => {
    renderCard(false)
    await screen.findByText('Cambio de aceite')
    expect(screen.getByRole('button', { name: 'Acciones del servicio' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Añadir M.O.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Añadir Material' })).toBeInTheDocument()
    expect(screen.getAllByRole('spinbutton').length).toBeGreaterThan(0)
  })

  it('facturada: todo es texto, sin acciones ni campos', async () => {
    renderCard(true)
    await screen.findByText('Cambio de aceite')
    expect(screen.getByText('Mantenimiento anual')).toBeInTheDocument()
    expect(screen.getByText('Revisar frenos')).toBeInTheDocument()
    expect(screen.getByText('Filtro de aceite')).toBeInTheDocument()
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0)
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
    const names = screen.queryAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '')
    for (const name of names) {
      expect(name).not.toMatch(/Añadir|Eliminar|Reordenar|Acciones|Estado|Quitar|Iniciar|Editar/)
    }
  })
})

describe('ServiceCard · líneas de M.O. (T-0054)', () => {
  async function setup() {
    const api = await import('@/features/workOrderServices/api/work-order-services-api')
    vi.mocked(api.createWorkOrderServiceLaborRequest).mockReset()
    vi.mocked(api.updateWorkOrderServiceLaborRequest).mockReset()
    vi.mocked(api.updateWorkOrderServiceLaborRequest).mockResolvedValue({} as never)
    renderCard(false)
    await screen.findByText('Cambio de aceite')
    return api
  }

  async function addLabor() {
    const api = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'Añadir M.O.' }))
    const name = await screen.findByDisplayValue('Mano de obra')
    // La fila nueva es la última: su tiempo, el último par horas/minutos.
    const hours = () => screen.getAllByPlaceholderText('h').at(-1)!
    const minutes = () => screen.getAllByPlaceholderText('min').at(-1)!
    return { api, name, hours, minutes }
  }

  it('la línea nueva nace con «Mano de obra» y no se guarda sin tiempo', async () => {
    const { api, name, hours } = await addLabor()
    fireEvent.blur(name)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(api.createWorkOrderServiceLaborRequest).not.toHaveBeenCalled()
    expect(hours().closest('fieldset')?.textContent).toContain('Falta el tiempo')
  })

  it('se guarda al poner el tiempo, una sola vez y sin tener que escribir un nombre', async () => {
    const { api, hours } = await addLabor()
    vi.mocked(api.createWorkOrderServiceLaborRequest).mockResolvedValue({ id: 'l-new' } as never)

    fireEvent.change(hours(), { target: { value: '2' } })
    fireEvent.blur(hours())
    fireEvent.blur(hours())

    await waitFor(() => expect(api.createWorkOrderServiceLaborRequest).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(api.createWorkOrderServiceLaborRequest).toHaveBeenCalledTimes(1)
    expect(vi.mocked(api.createWorkOrderServiceLaborRequest).mock.calls[0][2]).toMatchObject({
      name: 'Mano de obra',
      billedMinutes: 120,
    })
  })

  it('lo que se escribe mientras se guarda no se pierde', async () => {
    const { api, hours, minutes } = await addLabor()
    let resolveCreate: (value: unknown) => void = () => {}
    vi.mocked(api.createWorkOrderServiceLaborRequest).mockImplementationOnce(
      () => new Promise((resolve) => (resolveCreate = resolve)) as never,
    )

    fireEvent.change(hours(), { target: { value: '1' } })
    fireEvent.blur(hours())
    await waitFor(() => expect(api.createWorkOrderServiceLaborRequest).toHaveBeenCalledTimes(1))
    fireEvent.change(minutes(), { target: { value: '30' } })
    fireEvent.blur(minutes())
    resolveCreate({ id: 'l-new' })

    await waitFor(() => expect(api.updateWorkOrderServiceLaborRequest).toHaveBeenCalled())
    expect(api.createWorkOrderServiceLaborRequest).toHaveBeenCalledTimes(1)
    expect(vi.mocked(api.updateWorkOrderServiceLaborRequest).mock.calls.at(-1)).toEqual([
      'wo1',
      's1',
      'l-new',
      { billedMinutes: 90 },
    ])
  })

  it('una línea guardada no se queda sin tiempo: vaciarlo no la cambia', async () => {
    const api = await setup()
    const hours = screen.getAllByPlaceholderText('h')[0]
    const minutes = screen.getAllByPlaceholderText('min')[0]
    expect((hours as HTMLInputElement).value).toBe('1')

    fireEvent.change(hours, { target: { value: '' } })
    fireEvent.change(minutes, { target: { value: '' } })
    fireEvent.blur(minutes)

    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(api.updateWorkOrderServiceLaborRequest).not.toHaveBeenCalled()
    await waitFor(() =>
      expect((screen.getAllByPlaceholderText('h')[0] as HTMLInputElement).value).toBe('1'),
    )
  })
})
