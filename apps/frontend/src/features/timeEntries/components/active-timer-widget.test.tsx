// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { TimeEntry } from '../model/types'
import { ActiveTimerWidget } from './active-timer-widget'

vi.mock('../api/time-entries-api', () => ({ stopEntryRequest: vi.fn() }))

const entry = {
  id: 't1',
  startedAt: new Date().toISOString(),
  finishedAt: null,
  workOrderService: { id: 's1', name: 'Frenos' },
  workOrder: {
    id: 'wo8',
    internalNumber: '8',
    vehicleId: null,
    vehiclePlateText: '1234ABC',
    vehicleBrandText: 'Seat',
    vehicleModelText: null,
    vehicle: null,
    customer: null,
  },
} as unknown as TimeEntry

describe('ActiveTimerWidget (T-0076)', () => {
  it('con vehículo temporal enseña la matrícula y la marca apuntadas en la OT', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ActiveTimerWidget entry={entry} />
      </QueryClientProvider>,
    )
    expect(screen.getByText(/1234ABC · Seat/)).toBeInTheDocument()
    expect(screen.getByText('#8')).toBeInTheDocument()
  })
})
