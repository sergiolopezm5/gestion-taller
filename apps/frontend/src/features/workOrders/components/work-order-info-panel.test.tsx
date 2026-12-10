// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkOrderReadOnlyContext } from '@/features/workOrders/model/work-order-read-only-context'
import { WorkOrderAssignmentContext } from '@/features/workOrders/hooks/work-order-assignment-context'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { WorkOrderInfoPanel } from './work-order-info-panel'

vi.mock('@/features/workOrders/components/work-order-entity-pickers', () => ({
  WorkOrderCustomerPicker: () => <div data-testid="customer-picker" />,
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
      <WorkOrderReadOnlyContext.Provider value={false}>
        <WorkOrderAssignmentContext.Provider value={{ assignment: assignment as never, subscribeSaved: () => () => {} }}>
          <WorkOrderInfoPanel order={order} />
        </WorkOrderAssignmentContext.Provider>
      </WorkOrderReadOnlyContext.Provider>,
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
