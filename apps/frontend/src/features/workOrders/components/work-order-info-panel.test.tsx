// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '@/shared/api/http-client'
import { describe, expect, it, vi } from 'vitest'
import { WorkOrderReadOnlyContext } from '@/features/workOrders/model/work-order-read-only-context'
import { WorkOrderAssignmentContext } from '@/features/workOrders/hooks/work-order-assignment-context'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { WorkOrderInfoPanel } from './work-order-info-panel'

vi.mock('@/features/workOrders/components/work-order-entity-pickers', () => ({
  WorkOrderCustomerPicker: () => <div data-testid="customer-picker" />,
}))
vi.mock('@/features/vehicleFluids/components/fluids-section', () => ({
  FluidsSection: () => <div data-testid="fluids-section" />,
}))
vi.mock('@/features/vehicles/components/vehicle-picker', () => ({
  VehiclePicker: () => <div data-testid="vehicle-picker" />,
}))

// RO26-000003: sin cliente, vehículo temporal, sin km y sin firma.
const order = {
  id: 'wo1',
  internalNumber: 'RO26-000003',
  createdAt: '2026-12-01T09:00:00Z',
  status: 'RECEIVED',
  priority: 'NORMAL',
  customerId: null,
  vehicleId: null,
  customer: null,
  vehicle: null,
  vehiclePlateText: '9999XYZ',
  notes: null,
  km: null,
  fuelLevel: null,
  consent: null,
} as unknown as WorkOrderDetail

const assignment = new Proxy(
  { customers: [], visibleVehicles: [], isSaving: false, customerLocked: false, vehicleLocked: false },
  { get: (target, key) => (key in target ? target[key as keyof typeof target] : key.toString().startsWith('temporary') ? '' : vi.fn()) },
)

describe('WorkOrderInfoPanel', () => {
  it('todas las secciones arrancan abiertas y avisan de lo que falta (D-334)', () => {
    render(
      <AppAlertProvider>
      <WorkOrderReadOnlyContext.Provider value={false}>
        <WorkOrderAssignmentContext.Provider value={{ assignment: assignment as never, subscribeSaved: () => () => {} }}>
          <WorkOrderInfoPanel order={order} />
        </WorkOrderAssignmentContext.Provider>
      </WorkOrderReadOnlyContext.Provider>
      </AppAlertProvider>,
    )

    for (const title of ['Orden', 'Cliente', 'Vehículo', 'Datos', 'Notas', 'Consentimiento']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${title}`) })).toHaveAttribute('aria-expanded', 'true')
    }
    expect(screen.getByRole('button', { name: /^Cliente.*Falta cliente/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Vehículo.*Falta ficha del vehículo, marca y modelo/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Datos.*Falta km/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Consentimiento.*Falta firma/ })).toBeTruthy()
    expect(screen.getByTestId('customer-picker')).toBeTruthy()
  })
})

describe('WorkOrderInfoPanel · guardado en línea (T-0059)', () => {
  const badRequest = (errors: Array<{ field: string; message: string }>) =>
    new ApiError(errors[0].message, 400, { statusCode: 400, errors })

  function setup() {
    const savePatchOrThrow = vi.fn<(payload: unknown) => Promise<void>>().mockResolvedValue(undefined)
    const inline = new Proxy(
      { customers: [], visibleVehicles: [], isSaving: false, customerLocked: true, vehicleLocked: true, savePatchOrThrow },
      { get: (target, key) => (key in target ? target[key as keyof typeof target] : key.toString().startsWith('temporary') ? '' : vi.fn()) },
    )
    const user = userEvent.setup()
    render(
      <AppAlertProvider>
        <WorkOrderReadOnlyContext.Provider value={false}>
          <WorkOrderAssignmentContext.Provider value={{ assignment: inline as never, subscribeSaved: () => () => {} }}>
            <WorkOrderInfoPanel order={{ ...order, km: 100, notes: 'Antes' } as WorkOrderDetail} />
          </WorkOrderAssignmentContext.Provider>
        </WorkOrderReadOnlyContext.Provider>
      </AppAlertProvider>,
    )
    return {
      user,
      savePatchOrThrow,
      km: () => screen.getByLabelText('Kilómetros'),
      notes: () => screen.getByLabelText('Notas de la orden'),
    }
  }

  it('km no válido: el error sale en su campo al salir y no se guarda', async () => {
    const { user, km, savePatchOrThrow } = setup()
    await user.clear(km())
    await user.type(km(), '-3')
    await user.tab()
    expect(await screen.findByText('Mínimo 0')).toBeInTheDocument()
    expect(km()).toHaveAttribute('aria-invalid', 'true')
    expect(savePatchOrThrow).not.toHaveBeenCalled()
  })

  it('km válido y distinto: se guarda al salir; igual al actual: no se guarda', async () => {
    const { user, km, savePatchOrThrow } = setup()
    await user.click(km())
    await user.tab()
    expect(savePatchOrThrow).not.toHaveBeenCalled()
    await user.clear(km())
    await user.type(km(), '250')
    await user.tab()
    await waitFor(() => expect(savePatchOrThrow).toHaveBeenCalledWith({ km: 250 }))
  })

  it('km vaciado: se guarda null', async () => {
    const { user, km, savePatchOrThrow } = setup()
    await user.clear(km())
    await user.tab()
    await waitFor(() => expect(savePatchOrThrow).toHaveBeenCalledWith({ km: null }))
  })

  it('un 400 del servidor con errors[{field:"km"}] acaba bajo el km (sin aviso modal) y con foco', async () => {
    const { user, km, savePatchOrThrow } = setup()
    savePatchOrThrow.mockRejectedValue(badRequest([{ field: 'km', message: 'Km no válidos' }]))
    await user.clear(km())
    await user.type(km(), '250')
    await user.tab()
    expect(await screen.findByText('Km no válidos')).toBeInTheDocument()
    expect(km()).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText('No se pudo guardar el cambio')).toBeNull()
    await waitFor(() => expect(km()).toHaveFocus())
  })

  it('un 400 con errors[{field:"notes"}] acaba bajo las notas', async () => {
    const { user, notes, savePatchOrThrow } = setup()
    savePatchOrThrow.mockRejectedValue(badRequest([{ field: 'notes', message: 'Notas no válidas' }]))
    await user.type(notes(), ' más')
    await user.tab()
    expect(await screen.findByText('Notas no válidas')).toBeInTheDocument()
    expect(notes()).toHaveAttribute('aria-invalid', 'true')
  })

  it('un error sin campo (500) sale en un aviso, no se pierde', async () => {
    const { user, km, savePatchOrThrow } = setup()
    savePatchOrThrow.mockRejectedValue(new ApiError('Error interno', 500))
    await user.clear(km())
    await user.type(km(), '250')
    await user.tab()
    expect(await screen.findByText('No se pudo guardar el cambio')).toBeInTheDocument()
    expect(screen.getByText('Error interno')).toBeInTheDocument()
  })

  it('notas: maxLength 2000 y contador N/2000', async () => {
    const { user, notes } = setup()
    expect(notes()).toHaveAttribute('maxLength', '2000')
    await user.click(notes())
    await user.paste('x'.repeat(2100))
    expect((notes() as HTMLTextAreaElement).value).toHaveLength(2000)
    expect(screen.getByText('2000/2000')).toBeInTheDocument()
  })
})
