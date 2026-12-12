// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { WorkOrderReadOnlyContext } from '@/features/workOrders/model/work-order-read-only-context'
import { ServiceTimeEntriesSection } from './service-time-entries-section'

vi.mock('@/features/auth/model/auth-store', () => ({
  useAuth: () => ({ user: { role: 'ADMIN', userId: 'u1' } }),
}))
vi.mock('../api/time-entries-api', () => ({
  getTimeEntriesRequest: vi.fn(async () => [
    {
      id: 't1',
      userId: 'u2',
      startedAt: '2026-01-01T09:00:00Z',
      finishedAt: '2026-01-01T10:00:00Z',
      notes: null,
      user: { id: 'u2', email: 'ana@taller.test', displayName: 'Ana', role: 'MECHANIC' },
      workOrder: { id: 'wo1', internalNumber: '1', vehicle: null, customer: null },
      workOrderService: { name: 'Frenos' },
    },
  ]),
  stopEntryRequest: vi.fn(),
  adminDeleteEntryRequest: vi.fn(),
}))
vi.mock('./admin-create-entry-dialog', () => ({ AdminCreateEntryDialog: () => null }))

function renderSection(readOnly: boolean) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppAlertProvider>
        <WorkOrderReadOnlyContext.Provider value={readOnly}>
          <ServiceTimeEntriesSection
            workOrderServiceId="s1"
            defaultOpen
            onStartTimer={vi.fn()}
            canStartTimer
          />
        </WorkOrderReadOnlyContext.Provider>
      </AppAlertProvider>
    </QueryClientProvider>,
  )
}

describe('ServiceTimeEntriesSection', () => {
  it('editable: permite iniciar fichaje y editar filas', async () => {
    renderSection(false)
    await screen.findByText('Ana')
    expect(screen.getByRole('button', { name: 'Iniciar fichaje' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Editar|Eliminar/ }).length).toBeGreaterThan(0)
  })

  it('facturada: lista los fichajes sin iniciar, editar ni borrar', async () => {
    renderSection(true)
    await screen.findByText('Ana')
    expect(screen.queryByRole('button', { name: /Iniciar fichaje|Detener fichaje/ })).toBeNull()
    expect(screen.queryAllByRole('button', { name: /Editar|Eliminar|Parar/ })).toHaveLength(0)
  })
})
