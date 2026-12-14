// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ReceiveVehicleDialog } from '@/features/appointments/components/receive-vehicle-dialog'
import type { Appointment } from '@/features/appointments/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

vi.mock('@/features/auth/model/auth-store', async () => (await import('@/test/auth-mock')).authStoreMock())

vi.mock('@/features/workOrders/components/signature-pad-field', () => ({ SignaturePadField: () => null }))

const APPOINTMENT = {
  id: 'a1',
  title: 'Cambio de aceite',
  customerId: null,
  vehicleId: null,
  customer: { name: 'Ana' },
} as unknown as Appointment

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup(appointment: Appointment = APPOINTMENT) {
  const onSubmit = vi.fn<(payload: unknown) => Promise<void>>().mockResolvedValue(undefined)
  const onServerError = vi.fn()
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <ReceiveVehicleDialog
        open
        appointment={appointment}
        customers={[]}
        vehicles={[]}
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
        onServerError={onServerError}
      />
    </AppAlertProvider>,
  )
  return {
    user,
    onSubmit,
    onServerError,
    onOpenChange,
    title: () => screen.getByLabelText('Título de la orden'),
    km: () => screen.getByLabelText('Kilometraje'),
    notes: () => screen.getByLabelText('Notas de recepción'),
    signer: () => screen.getByLabelText('Nombre del firmante'),
    submit: () => user.click(screen.getByRole('button', { name: 'Recibir vehículo' })),
  }
}

describe('ReceiveVehicleDialog (T-0059)', () => {
  it('km negativos: error al salir del campo', async () => {
    const { user, km } = setup()
    await user.type(km(), '-5')
    await user.tab()
    expect(await screen.findByText('Mínimo 0')).toBeInTheDocument()
    expect(km()).toHaveAttribute('aria-invalid', 'true')
  })

  it('enviar con km mal: foco en el km y no se envía; con el firmante sin errores', async () => {
    const { user, km, submit, onSubmit } = setup()
    await user.type(km(), '1.5')
    await submit()
    await waitFor(() => expect(km()).toHaveFocus())
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('maxLength y contador: título 120, notas 2000, firmante 200 (firmante precargado con el cliente)', async () => {
    const { user, title, notes, signer } = setup()
    expect(title()).toHaveAttribute('maxLength', '120')
    expect(notes()).toHaveAttribute('maxLength', '2000')
    expect(signer()).toHaveAttribute('maxLength', '200')
    expect(signer()).toHaveValue('Ana')
    await user.click(notes())
    await user.paste('n'.repeat(2100))
    expect((notes() as HTMLTextAreaElement).value).toHaveLength(2000)
    expect(screen.getByText('2000/2000')).toBeInTheDocument()
  })

  it('un 400 con consentSignature.signerName acaba en el firmante (fieldMap), sin banner y con foco', async () => {
    const { submit, onSubmit, onServerError, signer } = setup()
    onSubmit.mockRejectedValue(badRequest([{ field: 'consentSignature.signerName', message: 'Firmante no válido' }]))
    await submit()
    expect(await screen.findByText('Firmante no válido')).toBeInTheDocument()
    expect(signer()).toHaveAttribute('aria-invalid', 'true')
    expect(onServerError).toHaveBeenLastCalledWith(undefined)
    await waitFor(() => expect(signer()).toHaveFocus())
  })

  it('un 400 con promisedAt acaba en «Entrega prometida» (fieldMap promisedAt→promisedLocal)', async () => {
    const { submit, onSubmit } = setup()
    onSubmit.mockRejectedValue(badRequest([{ field: 'promisedAt', message: 'Fecha no válida' }]))
    await submit()
    expect(await screen.findByText('Fecha no válida')).toBeInTheDocument()
    expect(screen.getByLabelText('Entrega prometida al cliente')).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 400 con otro campo de la firma (consentSignature.signatureImageDataUrl) va al banner', async () => {
    const { submit, onSubmit, onServerError } = setup()
    onSubmit.mockRejectedValue(badRequest([{ field: 'consentSignature.signatureImageDataUrl', message: 'Firma demasiado grande' }]))
    await submit()
    await waitFor(() => expect(onServerError).toHaveBeenLastCalledWith('Firma demasiado grande'))
  })

  it('un 400 con un campo desconocido (tenantId) va al banner y no se pierde', async () => {
    const { submit, onSubmit, onServerError } = setup()
    onSubmit.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    await submit()
    await waitFor(() => expect(onServerError).toHaveBeenLastCalledWith('No permitido'))
  })

  it('un 400 con title acaba bajo el título de la orden', async () => {
    const { submit, onSubmit, title } = setup()
    onSubmit.mockRejectedValue(badRequest([{ field: 'title', message: 'Título no válido' }]))
    await submit()
    expect(await screen.findByText('Título no válido')).toBeInTheDocument()
    expect(title()).toHaveAttribute('aria-invalid', 'true')
  })

  it('«Descartar cambios» sale de isDirty: cerrar sin tocar no pregunta; tras escribir, sí', async () => {
    const { user, onOpenChange, notes } = setup()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    onOpenChange.mockClear()
    await user.type(notes(), 'x')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})
