// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AgendaItemSheet } from '@/features/schedule/components/agenda-item-sheet'
import type { WorkSlot } from '@/features/planning/model/types'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const mutation = { mutateAsync: vi.fn(), isPending: false }
vi.mock('@/features/planning/hooks/use-planning', () => ({
  invalidatePlanning: vi.fn(),
  useCapacityResources: () => ({ data: { mechanics: [{ id: 'm1', name: 'Paco' }] } }),
  useDeleteWorkSlot: () => mutation,
  useOwnerVisits: () => ({ visits: [] }),
  useUpdateWorkSlot: () => mutation,
}))
vi.mock('@/features/workflow/hooks/use-shop-day', () => ({ useSplitWorkSlot: () => mutation }))
vi.mock('@/features/workflow/hooks/use-slot-execution', () => ({
  useSlotExecution: () => ({ isPending: false, start: vi.fn(), pause: vi.fn(), complete: vi.fn() }),
}))

const SLOT = {
  id: 's1',
  label: 'Revisión',
  startAt: '2026-12-15T08:00:00.000Z',
  endAt: '2026-12-15T08:30:00.000Z',
  scheduledDate: null,
  durationMinutes: 30,
  status: 'PLANNED',
  isPinned: false,
  waitingReason: null,
  requiresBay: false,
  notes: null,
  startedAt: null,
  completedAt: null,
  appointmentId: null,
  workOrderId: null,
  mechanic: null,
  bay: null,
  vehicle: { plate: '1234ABC', label: 'Seat Ibiza' },
  customer: { name: null, phone: null },
  appointment: null,
  workOrder: null,
} as unknown as WorkSlot

describe('AgendaItemSheet (T-0070)', () => {
  it('al abrir el detalle no enfoca el selector «Mecánico» (en iOS se desplegaría solo)', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <AppAlertProvider>
            <AgendaItemSheet item={{ kind: 'SLOT', slot: SLOT } as never} canPlan onOpenChange={() => {}} onReceiveVehicle={() => {}} onEditVisits={() => {}} />
          </AppAlertProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const dialog = await screen.findByRole('dialog')
    const mechanic = screen.getByRole('combobox')
    expect(mechanic).toHaveDisplayValue('Sin asignar')
    await waitFor(() => expect(document.activeElement).toBe(dialog))
    expect(mechanic).not.toHaveFocus()
    expect(dialog.contains(document.activeElement)).toBe(true)
  })
})
