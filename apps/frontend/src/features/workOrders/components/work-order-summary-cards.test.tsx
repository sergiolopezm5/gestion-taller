// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkOrderReadOnlyContext } from '@/features/workOrders/model/work-order-read-only-context'
import { WorkOrderAssignmentContext } from '@/features/workOrders/hooks/work-order-assignment-context'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { WorkOrderSummaryCards } from './work-order-summary-cards'

vi.mock('@/features/workOrders/components/work-order-entity-pickers', () => ({
  WorkOrderCustomerPicker: () => <div data-testid="customer-picker" />,
}))
vi.mock('@/features/vehicles/components/vehicle-picker', () => ({
  VehiclePicker: () => <div data-testid="vehicle-picker" />,
}))

const order = {
  id: 'wo1',
  customerId: null,
  vehicleId: null,
  customer: null,
  vehicle: null,
  notes: 'El cliente avisa de un ruido al frenar',
  km: 120000,
  fuelLevel: 50,
  consent: null,
} as unknown as WorkOrderDetail

const assignment = {
  customers: [],
  visibleVehicles: [],
  customersLoading: false,
  vehiclesLoading: false,
  customerLocked: false,
  vehicleLocked: false,
  temporaryCustomerName: '',
  setTemporaryCustomerName: vi.fn(),
  temporaryCustomerPhone: '',
  setTemporaryCustomerPhone: vi.fn(),
  temporaryVehiclePlate: '',
  setTemporaryVehiclePlate: vi.fn(),
  temporaryVehicleBrand: '',
  setTemporaryVehicleBrand: vi.fn(),
  temporaryVehicleModel: '',
  setTemporaryVehicleModel: vi.fn(),
  setQuickCreate: vi.fn(),
  isSaving: false,
  savePatch: vi.fn(),
  requestCustomerSelection: vi.fn(),
  requestVehicleSelection: vi.fn(),
  saveTemporaryCustomer: vi.fn(),
  saveTemporaryVehicle: vi.fn(),
}

function renderCards(readOnly: boolean) {
  return render(
    <WorkOrderReadOnlyContext.Provider value={readOnly}>
      <WorkOrderAssignmentContext.Provider
        value={{ assignment: assignment as never, subscribeSaved: () => () => {} }}
      >
        <WorkOrderSummaryCards order={order} />
      </WorkOrderAssignmentContext.Provider>
    </WorkOrderReadOnlyContext.Provider>,
  )
}

describe('WorkOrderSummaryCards', () => {
  it('editable: las tarjetas de notas y datos son botones que se expanden', () => {
    renderCards(false)
    expect(screen.getAllByRole('button').length).toBeGreaterThanOrEqual(4)
  })

  it('facturada: solo texto, sin botones, campos ni selectores', () => {
    renderCards(true)
    expect(screen.getByText('El cliente avisa de un ruido al frenar')).toBeInTheDocument()
    expect(screen.getByText('Kilómetros: 120000')).toBeInTheDocument()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0)
    expect(screen.queryByTestId('customer-picker')).toBeNull()
    expect(screen.queryByTestId('vehicle-picker')).toBeNull()
  })

  it('avisa en amarillo de lo que falta: cliente, vehículo y firma (D-317)', () => {
    renderCards(false)
    for (const warning of ['Falta cliente', 'Falta vehículo', 'Falta firma']) {
      const icon = screen.getByTitle(warning)
      expect(icon).toHaveClass('text-warning')
      expect(icon).toHaveTextContent(warning)
    }
    expect(screen.getByText('Consentimiento: pendiente')).toBeInTheDocument()
  })
})
