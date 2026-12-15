// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { castrolProfile } from '@/features/vehicleFluids/testing/fixtures'
import { WorkOrderAssignmentContext } from '@/features/workOrders/hooks/work-order-assignment-context'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { WorkOrderReadOnlyContext } from '@/features/workOrders/model/work-order-read-only-context'
import { renderApp } from '@/test/render-app'
import { WorkOrderInfoPanel } from './work-order-info-panel'

const api = vi.hoisted(() => ({ getVehicleFluidsRequest: vi.fn() }))
vi.mock('@/features/vehicleFluids/api/vehicle-fluids-api', () => api)
vi.mock('@/features/auth/model/auth-store', () => ({ useAuth: () => ({ user: { role: 'MECHANIC' } }) }))
vi.mock('@/features/workOrders/components/work-order-entity-pickers', () => ({
  WorkOrderCustomerPicker: () => <div />,
}))
vi.mock('@/features/vehicles/components/vehicle-picker', () => ({ VehiclePicker: () => <div /> }))

const assignment = new Proxy(
  { customers: [], visibleVehicles: [], isSaving: false, customerLocked: false, vehicleLocked: false },
  { get: (target, key) => (key in target ? target[key as keyof typeof target] : key.toString().startsWith('temporary') ? '' : vi.fn()) },
)

const baseOrder = {
  id: 'wo1',
  internalNumber: 'RO26-000003',
  createdAt: '2026-12-01T09:00:00Z',
  status: 'RECEIVED',
  priority: 'NORMAL',
  customerId: null,
  vehicleId: null,
  customer: null,
  vehicle: null,
  vehiclePlateText: null,
  notes: null,
  km: null,
  fuelLevel: null,
  consent: null,
}

function mount(over: Record<string, unknown>, readOnly = false) {
  return renderApp(
    <WorkOrderReadOnlyContext.Provider value={readOnly}>
      <WorkOrderAssignmentContext.Provider value={{ assignment: assignment as never, subscribeSaved: () => () => {} }}>
        <WorkOrderInfoPanel order={{ ...baseOrder, ...over } as unknown as WorkOrderDetail} />
      </WorkOrderAssignmentContext.Provider>
    </WorkOrderReadOnlyContext.Provider>,
  )
}

beforeEach(() => api.getVehicleFluidsRequest.mockReset())

describe('WorkOrderInfoPanel · fluidos (T-0073, T-0082)', () => {
  it('«Vehículo» y «Fluidos y capacidades» van en una sola tarjeta, fluidos debajo y separados', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [castrolProfile] })
    mount({ vehicleId: 'v1', vehicle: { id: 'v1', plate: '5502NCV', vin: null } })
    const fluids = (await screen.findByRole('button', { name: /Fluidos y capacidades/ })).closest('section')
    const vehicle = screen.getByRole('button', { name: /^Vehículo/ }).closest('section')
    const card = screen.getByTestId('vehicle-fluids-card-group')
    // Una tarjeta (borde y línea divisoria) con las dos secciones sin marco propio, una tras otra.
    expect(card).toHaveClass('divide-y', 'border')
    expect(vehicle?.parentElement).toBe(card)
    expect(fluids?.parentElement).toBe(card)
    expect(vehicle?.nextElementSibling).toBe(fluids)
    expect(vehicle).not.toHaveClass('border')
    expect(fluids).not.toHaveClass('border')
    expect(screen.getAllByRole('button', { name: /Fluidos y capacidades/ })).toHaveLength(1)
  })

  it('sin sección de fluidos la tarjeta solo lleva «Vehículo» (sin línea ni hueco)', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: false, profiles: [] })
    mount({ vehicleId: 'v1', vehicle: { id: 'v1', plate: '5502NCV', vin: null } })
    await waitFor(() => expect(api.getVehicleFluidsRequest).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByTestId('vehicle-fluids-card-group').children).toHaveLength(1))
  })

  it('matrícula temporal: monta la sección con la matrícula normalizada, plegada y «Sin consultar»', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [] })
    mount({ vehiclePlateText: '1234-bcd' })
    const header = await screen.findByRole('button', { name: /Fluidos y capacidades/ })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => expect(header).toHaveTextContent('Sin consultar'))
    expect(api.getVehicleFluidsRequest).toHaveBeenCalledWith('1234BCD')
  })

  it('vehículo de la ficha: usa su matrícula (manda sobre el texto temporal) y muestra el resumen', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [castrolProfile] })
    mount({ vehicleId: 'v1', vehicle: { id: 'v1', plate: '5502 ncv', vin: null }, vehiclePlateText: '1234BCD' })
    const header = await screen.findByRole('button', { name: /Fluidos y capacidades/ })
    await waitFor(() => expect(header).toHaveTextContent('Aceite 5W-30 · 4,3 L'))
    expect(api.getVehicleFluidsRequest).toHaveBeenCalledWith('5502NCV')
    expect(api.getVehicleFluidsRequest).not.toHaveBeenCalledWith('1234BCD')
  })

  it('en OT bloqueada (solo lectura) la sección también aparece', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue({ enabled: true, profiles: [castrolProfile] })
    mount({ vehicleId: 'v1', vehicle: { id: 'v1', plate: '5502NCV', vin: null } }, true)
    expect(await screen.findByRole('button', { name: /Fluidos y capacidades/ })).toBeInTheDocument()
  })

  it('sin matrícula, o con una no española, no hay sección ni petición', () => {
    mount({ vehiclePlateText: 'AB-123-CD' })
    expect(screen.queryByRole('button', { name: /Fluidos y capacidades/ })).toBeNull()
    expect(api.getVehicleFluidsRequest).not.toHaveBeenCalled()
  })
})
