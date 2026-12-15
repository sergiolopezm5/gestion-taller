// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { adminCreateEntryRequest, adminUpdateEntryRequest } from '../api/time-entries-api'
import { getWorkOrdersRequestWithSearch } from '@/features/workOrders/api/work-orders-api'
import type { TimeEntry } from '../model/types'
import { AdminCreateEntryDialog } from './admin-create-entry-dialog'

vi.mock('../api/time-entries-api', () => ({
  adminCreateEntryRequest: vi.fn(),
  adminUpdateEntryRequest: vi.fn(),
}))
vi.mock('@/features/users/api/users-api', () => ({
  getTenantUsersRequest: vi.fn(async () => [{ id: 'u1', email: 'juan@taller.es', displayName: 'Juan' }]),
}))
vi.mock('@/features/workOrders/api/work-orders-api', () => ({
  getWorkOrdersRequestWithSearch: vi.fn(async () => [
    { id: 'wo1', internalNumber: '7', status: 'IN_PROGRESS', vehicle: { plate: '1234ABC' }, customer: null },
  ]),
}))
vi.mock('@/features/workOrderServices/api/work-order-services-api', () => ({
  getWorkOrderServicesRequest: vi.fn(async () => [{ id: 's1', name: 'Frenos', isDefault: true }]),
}))

const entry = {
  id: 't1',
  userId: 'u1',
  workOrderId: 'wo1',
  workOrderServiceId: 's1',
  startedAt: '2026-12-14T09:00:00',
  finishedAt: null,
  notes: null,
} as unknown as TimeEntry

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function renderDialog(editingEntry: TimeEntry | null = entry) {
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <AppAlertProvider>
        <AdminCreateEntryDialog open onOpenChange={onOpenChange} editingEntry={editingEntry} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    user,
    onOpenChange,
    start: () => screen.getByLabelText(/^Hora inicio/),
    finish: () => screen.getByLabelText('Hora fin (opcional)'),
    notes: () => screen.getByLabelText('Notas (opcional)'),
    submit: () => user.click(screen.getByRole('button', { name: 'Guardar' })),
  }
}

beforeEach(() => {
  vi.mocked(adminCreateEntryRequest).mockReset()
  vi.mocked(adminUpdateEntryRequest).mockReset()
})

describe('AdminCreateEntryDialog (T-0059)', () => {
  it('fin igual o anterior al inicio: error en el campo del fin al salir; al corregir el fin desaparece', async () => {
    const { user, finish } = renderDialog()
    await screen.findByLabelText(/^Hora inicio/)
    fireEvent.change(finish(), { target: { value: '2026-12-14T08:00' } })
    await user.click(finish())
    await user.tab()
    expect(await screen.findByText('El fin debe ser posterior al inicio.')).toBeInTheDocument()
    expect(finish()).toHaveAttribute('aria-invalid', 'true')
    fireEvent.change(finish(), { target: { value: '2026-12-14T10:00' } })
    await waitFor(() => expect(finish()).not.toHaveAttribute('aria-invalid'))
  })

  it('con el fin ya tocado, mover el inicio por encima del fin revalida el fin (regresión: touchedFields viejo)', async () => {
    const { user, start, finish } = renderDialog()
    await screen.findByLabelText(/^Hora inicio/)
    fireEvent.change(finish(), { target: { value: '2026-12-14T10:00' } })
    await user.click(finish())
    await user.tab()
    expect(finish()).not.toHaveAttribute('aria-invalid')
    fireEvent.change(start(), { target: { value: '2026-12-14T12:00' } })
    await waitFor(() => expect(finish()).toHaveAttribute('aria-invalid', 'true'))
  })

  it('enviar con inicio vacío y fin anterior: foco en el inicio (primero del DOM) y no se envía', async () => {
    const { start, finish, submit } = renderDialog()
    await screen.findByLabelText(/^Hora inicio/)
    fireEvent.change(start(), { target: { value: '' } })
    await submit()
    await waitFor(() => expect(start()).toHaveFocus())
    expect(start()).toHaveAttribute('aria-invalid', 'true')
    expect(finish()).not.toHaveAttribute('aria-invalid')
    expect(adminUpdateEntryRequest).not.toHaveBeenCalled()
  })

  it('con solo el fin mal, el foco va al fin', async () => {
    const { finish, submit } = renderDialog()
    await screen.findByLabelText(/^Hora inicio/)
    fireEvent.change(finish(), { target: { value: '2026-12-14T08:00' } })
    await submit()
    await waitFor(() => expect(finish()).toHaveFocus())
  })

  it('alta vacía: pide mecánico y OT, con el error en cada selector y foco en el primero', async () => {
    const { user } = renderDialog(null)
    await screen.findByLabelText(/^Hora inicio/)
    await user.click(screen.getByRole('button', { name: 'Crear fichaje' }))
    expect(await screen.findByText('Selecciona un mecánico')).toBeInTheDocument()
    expect(screen.getByText('Selecciona una orden de trabajo')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: /Selecciona un usuario/ })).toHaveFocus())
    expect(adminCreateEntryRequest).not.toHaveBeenCalled()
  })

  it('notas: maxLength 2000 y contador', async () => {
    const { user, notes } = renderDialog()
    await screen.findByLabelText(/^Hora inicio/)
    expect(notes()).toHaveAttribute('maxLength', '2000')
    await user.click(notes())
    await user.paste('n'.repeat(2100))
    expect((notes() as HTMLTextAreaElement).value).toHaveLength(2000)
    expect(screen.getByText('2000/2000')).toBeInTheDocument()
  })

  it('un 400 con workOrderServiceId (fieldMap → serviceId) acaba bajo el selector de servicio', async () => {
    vi.mocked(adminUpdateEntryRequest).mockRejectedValueOnce(
      badRequest([{ field: 'workOrderServiceId', message: 'El servicio no es de esta OT' }]),
    )
    const { submit } = renderDialog()
    await screen.findByRole('button', { name: /Frenos/ })
    await submit()
    expect(await screen.findByText('El servicio no es de esta OT')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Frenos/ })).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 400 con startedAt acaba en la hora de inicio; uno desconocido (tenantId) va al banner', async () => {
    vi.mocked(adminUpdateEntryRequest).mockRejectedValueOnce(
      badRequest([
        { field: 'startedAt', message: 'Inicio no válido' },
        { field: 'tenantId', message: 'No permitido' },
      ]),
    )
    const { start, submit } = renderDialog()
    await screen.findByRole('button', { name: /Frenos/ })
    await submit()
    expect(await screen.findByText('Inicio no válido')).toBeInTheDocument()
    expect(start()).toHaveAttribute('aria-invalid', 'true')
    expect(await screen.findByText('No permitido')).toBeInTheDocument()
  })
})

describe('AdminCreateEntryDialog · OT con vehículo temporal (T-0076)', () => {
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
        vehicleModelText: null,
        customer: null,
      },
    ] as unknown as Awaited<ReturnType<typeof getWorkOrdersRequestWithSearch>>)
    const { user } = renderDialog(null)
    await user.click(await screen.findByRole('button', { name: /Selecciona una OT/ }))
    const search = await screen.findByPlaceholderText('Buscar por matrícula, nº OT o cliente...')
    expect(await screen.findByRole('button', { name: '1234ABC · Seat · #8' })).toBeInTheDocument()

    await user.type(search, '1234')
    expect(screen.getByRole('button', { name: '1234ABC · Seat · #8' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /9999XYZ/ })).toBeNull()

    await user.clear(search)
    await user.type(search, 'Seat')
    expect(screen.getByRole('button', { name: '1234ABC · Seat · #8' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /9999XYZ/ })).toBeNull()
  })
})
