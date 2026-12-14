// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { ApiError } from '@/shared/api/http-client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { getWorkOrderServicesRequest } from '@/features/workOrderServices/api/work-order-services-api'
import type { WorkOrderService } from '@/features/workOrderServices/model/types'
import { startOwnEntryRequest } from '../api/time-entries-api'
import { getWorkOrdersRequestWithSearch } from '@/features/workOrders/api/work-orders-api'
import { StartTimerModal } from './start-timer-modal'

vi.mock('@/features/auth/model/auth-store', () => ({
  useAuth: () => ({ user: { role: 'MECHANIC', userId: 'u1' } }),
}))
vi.mock('../api/time-entries-api', () => ({
  getTimeEntriesRequest: vi.fn(async () => []),
  startOwnEntryRequest: vi.fn(async () => ({})),
}))
vi.mock('@/features/workOrders/api/work-orders-api', () => ({
  getWorkOrdersRequestWithSearch: vi.fn(async () => [
    { id: 'wo1', internalNumber: '7', status: 'IN_PROGRESS', vehicle: { plate: '1234ABC' }, customer: null },
  ]),
}))
vi.mock('@/features/workOrderServices/api/work-order-services-api', () => ({
  getWorkOrderServicesRequest: vi.fn(),
}))

const svc = (id: string, name: string, isDefault: boolean) =>
  ({ id, name, isDefault, position: 0 }) as unknown as WorkOrderService

function renderModal(props: { prefilledWorkOrderId?: string; prefilledServiceId?: string } = { prefilledWorkOrderId: 'wo1' }) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppAlertProvider>
        <StartTimerModal open onOpenChange={vi.fn()} {...props} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
}

describe('StartTimerModal · servicio (T-0055)', () => {
  beforeEach(() => {
    vi.mocked(startOwnEntryRequest).mockClear()
  })

  it('con varios servicios pide el servicio y preselecciona el principal aunque no sea el primero', async () => {
    vi.mocked(getWorkOrderServicesRequest).mockResolvedValue([
      svc('s2', 'Frenos', false),
      svc('s1', '', true),
    ])
    renderModal()

    expect(await screen.findByText('Servicio')).toBeInTheDocument()
    // El principal sin nombre se muestra como «Servicio principal», ya elegido.
    expect(await screen.findByRole('button', { name: /Servicio principal/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Iniciar' }))
    await waitFor(() => expect(startOwnEntryRequest).toHaveBeenCalled())
    expect(vi.mocked(startOwnEntryRequest).mock.calls[0][0]).toMatchObject({
      workOrderId: 'wo1',
      workOrderServiceId: 's1',
    })
  })

  it('con un solo servicio no se pide servicio', async () => {
    vi.mocked(getWorkOrderServicesRequest).mockResolvedValue([svc('s1', '', true)])
    renderModal()

    await waitFor(() => expect(getWorkOrderServicesRequest).toHaveBeenCalled())
    await screen.findByText('Notas (opcional)')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByText('Servicio')).toBeNull()
    expect(screen.queryByText('Selecciona un servicio...')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Iniciar' }))
    await waitFor(() => expect(startOwnEntryRequest).toHaveBeenCalled())
    expect(vi.mocked(startOwnEntryRequest).mock.calls[0][0]).toMatchObject({ workOrderId: 'wo1' })
  })
})

describe('StartTimerModal · formulario (T-0059)', () => {
  const badRequest = (errors: Array<{ field: string; message: string }>) =>
    new ApiError(errors[0].message, 400, { statusCode: 400, errors })

  beforeEach(() => {
    vi.mocked(startOwnEntryRequest).mockReset()
    vi.mocked(getWorkOrderServicesRequest).mockResolvedValue([svc('s1', '', true)])
  })

  it('sin OT elegida: el botón no está desactivado, enviar marca la OT y no se envía', async () => {
    renderModal({})
    const user = userEvent.setup()
    const submit = await screen.findByRole('button', { name: 'Iniciar' })
    expect(submit).toBeEnabled()
    await user.click(submit)
    expect(await screen.findByText('Selecciona una orden de trabajo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Selecciona una OT/ })).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(screen.getByRole('button', { name: /Selecciona una OT/ })).toHaveFocus())
    expect(startOwnEntryRequest).not.toHaveBeenCalled()
  })

  it('notas: maxLength 2000 y contador', async () => {
    renderModal()
    const user = userEvent.setup()
    const notes = await screen.findByLabelText('Notas (opcional)')
    expect(notes).toHaveAttribute('maxLength', '2000')
    expect(screen.getByText('0/2000')).toBeInTheDocument()
    await user.click(notes)
    await user.paste('n'.repeat(2100))
    expect((notes as HTMLTextAreaElement).value).toHaveLength(2000)
    expect(screen.getByText('2000/2000')).toBeInTheDocument()
  })

  it('un 400 con errors[{field:"notes"}] acaba bajo las notas y no en el banner', async () => {
    vi.mocked(startOwnEntryRequest).mockRejectedValueOnce(badRequest([{ field: 'notes', message: 'Notas no válidas' }]))
    renderModal()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Iniciar' }))
    expect(await screen.findByText('Notas no válidas')).toBeInTheDocument()
    expect(screen.getByLabelText('Notas (opcional)')).toHaveAttribute('aria-invalid', 'true')
  })

  // Regresión (T-0059 qa): el selector de servicio estaba fuera de un FormField y el error se perdía.
  it('un 400 con workOrderServiceId (fieldMap → serviceId) se ve en pantalla, no se pierde', async () => {
    vi.mocked(getWorkOrderServicesRequest).mockResolvedValue([svc('s2', 'Frenos', false), svc('s1', '', true)])
    vi.mocked(startOwnEntryRequest).mockRejectedValueOnce(
      badRequest([{ field: 'workOrderServiceId', message: 'El servicio no es de esta OT' }]),
    )
    renderModal()
    const user = userEvent.setup()
    await screen.findByRole('button', { name: /Servicio principal/ })
    await user.click(screen.getByRole('button', { name: 'Iniciar' }))
    expect(await screen.findByText('El servicio no es de esta OT')).toBeInTheDocument()
  })

  it('un 400 con un campo desconocido va al banner', async () => {
    vi.mocked(startOwnEntryRequest).mockRejectedValueOnce(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    renderModal()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Iniciar' }))
    expect(await screen.findByText('No permitido')).toBeInTheDocument()
  })
})

describe('StartTimerModal · OT con vehículo temporal (T-0076)', () => {
  it('se ve la matrícula temporal y se encuentra buscando por matrícula o marca', async () => {
    vi.mocked(getWorkOrdersRequestWithSearch).mockResolvedValueOnce([
      { id: 'wo7', internalNumber: '7', status: 'IN_PROGRESS', vehicle: { plate: '9999XYZ' }, customer: null },
      {
        id: 'wo8',
        internalNumber: '8',
        status: 'IN_PROGRESS',
        vehicle: null,
        vehiclePlateText: '1234ABC',
        vehicleBrandText: 'Seat',
        vehicleModelText: 'Ibiza',
        customer: null,
      },
    ] as unknown as Awaited<ReturnType<typeof getWorkOrdersRequestWithSearch>>)
    vi.mocked(getWorkOrderServicesRequest).mockResolvedValue([svc('s1', '', true)])
    renderModal({})
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Selecciona una OT/ }))
    const search = await screen.findByPlaceholderText('Buscar por matrícula, nº OT o cliente...')

    // Marca y modelo en la línea secundaria.
    expect(await screen.findByText('1234ABC')).toBeInTheDocument()
    expect(screen.getByText('#8 · Seat Ibiza')).toBeInTheDocument()

    await user.type(search, '1234')
    expect(screen.getByText('1234ABC')).toBeInTheDocument()
    expect(screen.queryByText('9999XYZ')).toBeNull()

    await user.clear(search)
    await user.type(search, 'seat')
    expect(screen.getByText('1234ABC')).toBeInTheDocument()
    expect(screen.queryByText('9999XYZ')).toBeNull()

    await user.click(screen.getByText('1234ABC'))
    expect(await screen.findByRole('button', { name: /1234ABC · Seat Ibiza · #8/ })).toBeInTheDocument()
  })
})
