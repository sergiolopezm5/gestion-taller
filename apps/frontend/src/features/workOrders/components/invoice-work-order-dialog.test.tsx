// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '@/shared/api/http-client'
import { invoiceWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { getTimeEntriesRequest } from '@/features/timeEntries/api/time-entries-api'
import { InvoiceWorkOrderDialog } from './invoice-work-order-dialog'

vi.mock('@/features/timeEntries/api/time-entries-api', () => ({ getTimeEntriesRequest: vi.fn() }))
vi.mock('@/features/workOrders/api/work-orders-api', () => ({ invoiceWorkOrderRequest: vi.fn() }))

const order = {
  id: 'wo1',
  internalNumber: '42',
  status: 'DONE',
  customer: { name: 'Cliente' },
  vehicle: { plate: '1234ABC' },
} as unknown as WorkOrderDetail

function entry(id: string, name: string) {
  return {
    id,
    userId: id,
    startedAt: '2026-01-01T09:30:00',
    finishedAt: null,
    user: { id, email: `${id}@taller.test`, displayName: name, role: 'MECHANIC' },
  }
}

function renderDialog() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppAlertProvider>
      <InvoiceWorkOrderDialog
        open
        onOpenChange={vi.fn()}
        order={order}
        serviceCount={1}
        partCount={0}
        laborCount={0}
      />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
}

describe('InvoiceWorkOrderDialog', () => {
  it('avisa de los fichajes en marcha que se cerrarán al facturar', async () => {
    vi.mocked(getTimeEntriesRequest).mockResolvedValue([entry('a', 'Ana'), entry('b', 'Luis')] as never)
    renderDialog()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Hay 2 fichajes en marcha')
    expect(alert).toHaveTextContent('Ana · desde 09:30')
    expect(alert).toHaveTextContent('Luis · desde 09:30')
    expect(alert).toHaveTextContent('Se cerrarán al facturar.')
    expect(getTimeEntriesRequest).toHaveBeenCalledWith({ workOrderId: 'wo1', active: 'true' })
  })

  it('sin fichajes en marcha no muestra el aviso', async () => {
    vi.mocked(getTimeEntriesRequest).mockResolvedValue([])
    renderDialog()
    await screen.findByText('La orden está lista para facturar.')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('InvoiceWorkOrderDialog · error del servidor (T-0059)', () => {
  it('un fallo al facturar sale en el banner del diálogo, también si el 400 trae errors[] sin campo', async () => {
    vi.mocked(getTimeEntriesRequest).mockResolvedValue([] as never)
    vi.mocked(invoiceWorkOrderRequest).mockRejectedValue(
      new ApiError('La orden no está terminada', 400, { statusCode: 400, errors: [{ field: 'status', message: 'La orden no está terminada' }] }),
    )
    renderDialog()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Facturar orden' }))
    await waitFor(() => expect(screen.getByText('La orden no está terminada')).toBeInTheDocument())
  })
})

