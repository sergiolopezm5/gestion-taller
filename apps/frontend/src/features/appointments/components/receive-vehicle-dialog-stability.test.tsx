// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ReceiveVehicleDialog } from '@/features/appointments/components/receive-vehicle-dialog'
import type { Appointment } from '@/features/appointments/model/types'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

vi.mock('@/features/auth/model/auth-store', async () => (await import('@/test/auth-mock')).authStoreMock())

vi.mock('@/features/workOrders/components/signature-pad-field', () => ({
  SignaturePadField: ({ value, onChange }: { value?: string | null; onChange: (v: string | null) => void }) => (
    <div>
      <span data-testid="firma">{value ?? ''}</span>
      <button type="button" onClick={() => onChange('data:image/png;base64,FIRMA')}>
        Firmar
      </button>
    </div>
  ),
}))

const appointment = (id: string, title: string, customerName = 'Ana') =>
  ({ id, title, customerId: null, vehicleId: null, customer: { name: customerName } }) as unknown as Appointment

function Dialog({ appt, open = true }: { appt: Appointment; open?: boolean }) {
  return (
    <AppAlertProvider>
      <ReceiveVehicleDialog
        open={open}
        appointment={appt}
        customers={[]}
        vehicles={[]}
        onOpenChange={vi.fn()}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
      />
    </AppAlertProvider>
  )
}

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Kilometraje'), '5000')
  await user.type(screen.getByLabelText('Notas de recepción'), 'Golpe en el paragolpes')
  await user.click(screen.getByRole('button', { name: 'Firmar' }))
}

describe('ReceiveVehicleDialog: no pierde lo escrito al recargar la cita (T-0079)', () => {
  it('un objeto cita nuevo con el mismo id y datos distintos mantiene km, notas y firma', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Dialog appt={appointment('a1', 'Cambio de aceite')} />)
    await fill(user)
    expect(screen.getByTestId('firma')).toHaveTextContent('FIRMA')

    // Refresco de la lista de citas: otro objeto, mismo id, título y cliente cambiados en el servidor.
    rerender(<Dialog appt={appointment('a1', 'Cambio de aceite y filtros', 'Ana María')} />)

    expect(screen.getByLabelText('Kilometraje')).toHaveValue(5000)
    expect(screen.getByLabelText('Notas de recepción')).toHaveValue('Golpe en el paragolpes')
    expect(screen.getByTestId('firma')).toHaveTextContent('FIRMA')
  })

  it('con otra cita (otro id) el formulario se reinicia, también la firma', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Dialog appt={appointment('a1', 'Cambio de aceite')} />)
    await fill(user)

    rerender(<Dialog appt={appointment('a2', 'Frenos')} />)

    expect(screen.getByLabelText('Kilometraje')).toHaveValue(null)
    expect(screen.getByLabelText('Notas de recepción')).toHaveValue('')
    expect(screen.getByTestId('firma')).toHaveTextContent('')
    expect(screen.getByLabelText('Título de la orden')).toHaveValue('Frenos')
  })

  it('cerrar y volver a abrir la misma cita empieza limpio', async () => {
    const user = userEvent.setup()
    const appt = appointment('a1', 'Cambio de aceite')
    const { rerender } = render(<Dialog appt={appt} />)
    await fill(user)

    rerender(<Dialog appt={appt} open={false} />)
    rerender(<Dialog appt={appointment('a1', 'Cambio de aceite')} />)

    expect(await screen.findByLabelText('Kilometraje')).toHaveValue(null)
    expect(screen.getByTestId('firma')).toHaveTextContent('')
  })

  it('firmar sin escribir nada marca cambios: Cancelar pide confirmar', async () => {
    const user = userEvent.setup()
    render(<Dialog appt={appointment('a1', 'Cambio de aceite')} />)
    await user.click(await screen.findByRole('button', { name: 'Firmar' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
  })
})
