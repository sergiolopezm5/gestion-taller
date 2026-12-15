// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ReceiveVehicleDialog } from '@/features/appointments/components/receive-vehicle-dialog'
import type { Appointment } from '@/features/appointments/model/types'
import type { Customer } from '@/features/customers/model/types'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

vi.mock('@/features/auth/model/auth-store', async () => (await import('@/test/auth-mock')).authStoreMock())
vi.mock('@/features/workOrders/components/signature-pad-field', () => ({ SignaturePadField: () => null }))

type StubProps = {
  mode: 'customer' | 'vehicle'
  initialValue: string
  initialPhone?: string
  initialBrand?: string
  initialModel?: string
  customerId?: string
  onOpenChange: (open: boolean) => void
  onCustomerCreated?: (customer: unknown) => void
  onVehicleCreated?: (vehicle: unknown) => void
}

// Doble del alta rápida: enseña con qué se abre y deja crear o cancelar (el alta real se prueba aparte).
vi.mock('@/features/workOrders/components/work-order-quick-create-entity-dialog', () => ({
  WorkOrderQuickCreateEntityDialog: (props: StubProps) => (
    <div data-testid={`alta-${props.mode}`}>
      <span>
        inicial:{props.initialValue}|{props.initialPhone ?? props.initialBrand ?? ''}|{props.initialModel ?? ''}
      </span>
      <button
        type="button"
        onClick={() => {
          if (props.mode === 'customer') props.onCustomerCreated?.({ id: 'new-c', name: 'Cliente Nuevo' })
          else props.onVehicleCreated?.({ id: 'new-v', plate: '9999ZZZ', customerId: props.customerId })
          props.onOpenChange(false)
        }}
      >
        stub crear
      </button>
      <button type="button" onClick={() => props.onOpenChange(false)}>
        stub cancelar
      </button>
    </div>
  ),
}))

const TEMPORARY_APPOINTMENT = {
  id: 'a1',
  status: 'SCHEDULED',
  title: 'Cambio de aceite',
  customerId: null,
  vehicleId: null,
  customerContactName: 'Laura Pérez',
  customerContactPhone: '600111222',
  vehiclePlateText: '9999ZZZ',
  vehicleBrandText: 'Seat',
  vehicleModelText: 'Ibiza',
} as unknown as Appointment

const CUSTOMERS = [{ id: 'c1', name: 'Ana' }] as unknown as Customer[]

function setup(appointment: Appointment = TEMPORARY_APPOINTMENT) {
  const onOpenChange = vi.fn()
  const onSubmit = vi.fn<(payload: unknown) => Promise<void>>().mockResolvedValue(undefined)
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <ReceiveVehicleDialog
        open
        appointment={appointment}
        customers={CUSTOMERS}
        vehicles={[]}
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
      />
    </AppAlertProvider>,
  )
  return {
    user,
    onOpenChange,
    onSubmit,
    customerTrigger: () => screen.getByRole('button', { name: /Laura Pérez|Cliente Nuevo|Ana/ }),
    vehicleTrigger: () => screen.getByRole('button', { name: /9999ZZZ/ }),
  }
}

describe('ReceiveVehicleDialog · altas rápidas (T-0077)', () => {
  it('el selector de cliente ofrece crear; el alta sale con el contacto de la cita y lo creado queda elegido', async () => {
    const { user, customerTrigger, onSubmit } = setup()
    await user.click(customerTrigger())
    await user.click(await screen.findByRole('button', { name: 'Nuevo cliente' }))
    expect(await screen.findByText('inicial:Laura Pérez|600111222|')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'stub crear' }))
    await waitFor(() => expect(screen.queryByTestId('alta-customer')).toBeNull())
    expect(customerTrigger()).toHaveTextContent('Cliente Nuevo')
    // El firmante sugerido pasa al cliente creado.
    expect(screen.getByLabelText('Nombre del firmante')).toHaveValue('Cliente Nuevo')

    await user.click(screen.getByRole('button', { name: 'Recibir vehículo' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ customerId: 'new-c' })))
  })

  it('cancelar el alta no cierra «Recibir vehículo» ni pierde km y notas', async () => {
    const { user, customerTrigger, onOpenChange } = setup()
    await user.type(screen.getByLabelText('Kilometraje'), '123456')
    await user.type(screen.getByLabelText('Notas de recepción'), 'Golpe en la aleta')

    await user.click(customerTrigger())
    await user.click(await screen.findByRole('button', { name: 'Nuevo cliente' }))
    await user.click(await screen.findByRole('button', { name: 'stub cancelar' }))

    await waitFor(() => expect(screen.queryByTestId('alta-customer')).toBeNull())
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(screen.getByLabelText('Kilometraje')).toHaveValue(123456)
    expect(screen.getByLabelText('Notas de recepción')).toHaveValue('Golpe en la aleta')
  })

  it('con cliente elegido, el alta de vehículo sale con la matrícula, marca y modelo de la cita y queda elegido', async () => {
    const { user, vehicleTrigger, onSubmit } = setup({ ...TEMPORARY_APPOINTMENT, customerId: 'c1' } as Appointment)
    await user.click(vehicleTrigger())
    await user.click(await screen.findByRole('button', { name: 'Nuevo vehículo' }))
    expect(await screen.findByText('inicial:9999ZZZ|Seat|Ibiza')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'stub crear' }))
    await waitFor(() => expect(screen.queryByTestId('alta-vehicle')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Recibir vehículo' }))
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ customerId: 'c1', vehicleId: 'new-v' })),
    )
  })

  it('sin cliente, crear vehículo ofrece crear antes el cliente y después abre el alta de vehículo', async () => {
    const { user, vehicleTrigger } = setup()
    await user.click(vehicleTrigger())
    await user.click(await screen.findByRole('button', { name: 'Nuevo vehículo' }))
    await user.click(await screen.findByRole('button', { name: 'Crear cliente rápido' }))

    expect(await screen.findByTestId('alta-customer')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'stub crear' }))
    expect(await screen.findByTestId('alta-vehicle')).toBeInTheDocument()
    expect(screen.getByText('inicial:9999ZZZ|Seat|Ibiza')).toBeInTheDocument()
  })
})
