// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { getWorkOrderServicesRequest } from '@/features/workOrderServices/api/work-order-services-api'
import type { WorkOrderService } from '@/features/workOrderServices/model/types'
import { startOwnEntryRequest } from '../api/time-entries-api'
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

function renderModal() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppAlertProvider>
        <StartTimerModal open onOpenChange={vi.fn()} prefilledWorkOrderId="wo1" />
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
