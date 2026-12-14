// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ReceiveVehicleDialog } from '@/features/appointments/components/receive-vehicle-dialog'
import type { Appointment } from '@/features/appointments/model/types'
import { draftKey, unblockDraftWrites, writeDraft } from '@/shared/forms/form-draft-storage'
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

const appointment = (id: string, extra: Partial<Appointment> = {}) =>
  ({ id, title: 'Cita', status: 'SCHEDULED', customerId: null, vehicleId: null, workOrderId: null, ...extra }) as unknown as Appointment
const key = (id: string) => draftKey({ tenantId: 't1', userId: 'u1', form: 'appointment-receive', scopeId: id })

function Dialog({ appt, onSubmit = vi.fn().mockResolvedValue(undefined) }: { appt: Appointment; onSubmit?: () => Promise<void> }) {
  return (
    <AppAlertProvider>
      <ReceiveVehicleDialog open appointment={appt} customers={[]} vehicles={[]} onOpenChange={vi.fn()} onSubmit={onSubmit} />
    </AppAlertProvider>
  )
}

beforeEach(() => {
  localStorage.clear()
  unblockDraftWrites()
})

describe('«Recibir vehículo» con borrador (T-0080)', () => {
  it('cada cita tiene su borrador y se recupera con la firma', async () => {
    const user = userEvent.setup()
    const first = render(<Dialog appt={appointment('a1')} />)
    await user.type(await screen.findByLabelText('Kilometraje'), '111')
    await user.click(screen.getByRole('button', { name: 'Firmar' }))
    first.unmount()
    expect(localStorage.getItem(key('a1'))).not.toBeNull()
    expect(localStorage.getItem(key('a2'))).toBeNull()

    const again = render(<Dialog appt={appointment('a1')} />)
    expect(await screen.findByLabelText('Kilometraje')).toHaveValue(111)
    expect(screen.getByTestId('firma')).toHaveTextContent('FIRMA')
    expect(screen.getByText(/Recuperado el borrador/)).toBeInTheDocument()
    again.unmount()

    render(<Dialog appt={appointment('a2')} />)
    expect(await screen.findByLabelText('Kilometraje')).toHaveValue(null)
    expect(screen.queryByText(/Recuperado el borrador/)).not.toBeInTheDocument()
  })

  it.each([
    ['cita ya completada', appointment('a1', { status: 'COMPLETED' })],
    ['cita con otra OT que al guardar', appointment('a1', { workOrderId: 'wo-2' })],
  ])('%s: el borrador se descarta', async (_n, current) => {
    writeDraft({ tenantId: 't1', userId: 'u1', form: 'appointment-receive', scopeId: 'a1' }, 1, {
      values: { km: '999', notes: '', title: '', customerId: '', vehicleId: '', fuelLevel: null, promisedLocal: '', priority: 'NORMAL', signerName: '', signature: '' },
      meta: { workOrderId: null },
    })
    render(<Dialog appt={current} />)
    expect(await screen.findByLabelText('Kilometraje')).toHaveValue(null)
    expect(localStorage.getItem(key('a1'))).toBeNull()
  })

  it('recibir con éxito borra el borrador', async () => {
    const user = userEvent.setup()
    render(<Dialog appt={appointment('a1')} />)
    await user.type(await screen.findByLabelText('Kilometraje'), '5')
    await user.click(screen.getByRole('button', { name: 'Recibir vehículo' }))
    await vi.waitFor(() => expect(localStorage.getItem(key('a1'))).toBeNull())
  })
})
