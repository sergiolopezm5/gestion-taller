// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppointmentForm } from '@/features/appointments/components/appointment-form'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import type { Vehicle } from '@/features/vehicles/model/types'

// Sin peticiones: agenda, recursos, plantillas y estimaciones.
const blocking: Array<{ key: string; conflict: { message: string } }> = []
vi.mock('@/features/planning/hooks/use-visit-conflicts', () => ({
  useVisitConflicts: () => ({ conflictsFor: () => [], endFor: () => null, blocking, isChecking: false }),
}))
vi.mock('@/features/planning/hooks/use-planning', () => ({ useCapacityResources: () => ({ data: undefined }) }))
vi.mock('@/features/planning/components/day-planner', () => ({ DayPlanner: () => null }))
vi.mock('@/features/serviceTemplates/api/service-templates-api', () => ({ getServiceTemplatesRequest: async () => [] }))

// Sin cliente: al elegirlo, el vehículo no trae a nadie y se puede probar el aviso «Continuar sin contacto».
const VEHICLE = { id: 'v1', plate: '1234ABC', brand: 'Seat', model: 'Ibiza', customerId: '' } as unknown as Vehicle

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

type Props = Partial<React.ComponentProps<typeof AppointmentForm>>

function setup(props: Props = {}) {
  const onSubmit = vi.fn<(payload: unknown) => Promise<void>>().mockResolvedValue(undefined)
  const onServerError = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const utils = render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <AppointmentForm
          formId="appt"
          mode="create"
          customers={[]}
          vehicles={[VEHICLE]}
          onSubmit={onSubmit}
          onServerError={onServerError}
          {...props}
        />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    ...utils,
    user,
    onSubmit,
    onServerError,
    service: () => screen.getByLabelText('Servicio 1'),
    vehicleButton: () => screen.getByRole('button', { name: /Seleccionar vehículo|1234ABC/ }),
    submit: () => user.click(screen.getByRole('button', { name: 'Crear cita' })),
    async pickVehicle() {
      await user.click(screen.getByRole('button', { name: /Seleccionar vehículo/ }))
      await user.click(await screen.findByText('Seat Ibiza'))
    },
  }
}

/** Hueco elegido en el calendario + nombre del servicio: solo falta el vehículo. */
const FILLED: Props = { defaultStartLocal: '2026-12-14T09:00', defaultEndLocal: '2026-12-14T10:00', defaultTitle: 'Cambio de aceite' }

beforeEach(() => {
  blocking.length = 0
})

describe('AppointmentForm (piloto T-0058)', () => {
  it('enviar sin vehículo ni fecha y con un servicio sin nombre: errores en cada sitio y foco en el primero del DOM', async () => {
    const { submit, onSubmit, vehicleButton, service } = setup()
    await submit()

    expect(await screen.findByText('Selecciona un vehículo o indica una matrícula temporal.')).toBeInTheDocument()
    expect(screen.getByText('El nombre del servicio es obligatorio.')).toBeInTheDocument()
    expect(screen.getByText(/Indica al menos el día de la primera visita/)).toBeInTheDocument()

    expect(vehicleButton()).toHaveAttribute('aria-invalid', 'true')
    expect(service()).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Día de la visita 1')).toHaveAttribute('aria-invalid', 'true')

    // El vehículo es lo primero en pantalla: ahí va el foco (un botón de picker, no un input).
    await waitFor(() => expect(vehicleButton()).toHaveFocus())
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('con vehículo puesto, el primer error es el del servicio', async () => {
    const { submit, service, pickVehicle } = setup()
    await pickVehicle()
    await submit()
    await waitFor(() => expect(service()).toHaveFocus())
  })

  it('contador del nombre de servicio en 200 y notas en 2000', async () => {
    const { user, service } = setup()
    expect(service()).toHaveAttribute('maxLength', '200')
    await user.click(service())
    await user.paste('a'.repeat(250))
    expect((service() as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()

    const notes = screen.getByLabelText(/Notas generales del cliente/)
    expect(notes).toHaveAttribute('maxLength', '2000')
    expect(screen.getByText('0/2000')).toBeInTheDocument()
  })

  // Regresión T-0058: `trigger('jobs.N')` no dejaba el error; se dispara `jobs.N.name` al salir.
  it('salir del nombre de servicio vacío ya marca el error (validación al salir)', async () => {
    const { user, service } = setup()
    await user.click(service())
    await user.tab()
    expect(await screen.findByText('El nombre del servicio es obligatorio.')).toBeInTheDocument()
  })

  it('todo válido y sin cliente ni contacto: avisa «Continuar sin contacto» y solo guarda al confirmar', async () => {
    const { user, submit, onSubmit, pickVehicle } = setup(FILLED)
    await pickVehicle()
    await submit()
    expect(await screen.findByText('Continuar sin contacto')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ title: 'Cambio de aceite', vehicleId: 'v1', customerId: null })
  })

  it('cancelar el aviso «Continuar sin contacto» no guarda', async () => {
    const { user, submit, onSubmit, pickVehicle } = setup(FILLED)
    await pickVehicle()
    await submit()
    await screen.findByText('Continuar sin contacto')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('con conflictos bloqueantes sigue saliendo «La agenda está ocupada»', async () => {
    blocking.push({ key: 'k', conflict: { message: 'Solapa con otra cita' } })
    const { user, submit, onSubmit, pickVehicle } = setup({ ...FILLED, initialAppointment: undefined })
    await pickVehicle()
    await submit()
    await user.click(await screen.findByRole('button', { name: 'Continuar' })) // sin contacto
    expect(await screen.findByText('La agenda está ocupada a esa hora')).toBeInTheDocument()
    expect(screen.getByText('Solapa con otra cita')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Guardar igualmente' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
  })

  it('un 400 con errors[{field:"jobs.0.name"}]: error bajo el servicio, sin banner, y el foco allí', async () => {
    const { user, submit, onSubmit, onServerError, service, pickVehicle } = setup(FILLED)
    onSubmit.mockRejectedValue(badRequest([{ field: 'jobs.0.name', message: 'Máximo 200 caracteres' }]))
    await pickVehicle()
    await submit()
    await user.click(await screen.findByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Máximo 200 caracteres')).toBeInTheDocument()
    expect(service()).toHaveAttribute('aria-invalid', 'true')
    expect(onServerError).toHaveBeenLastCalledWith(undefined)
    await waitFor(() => expect(service()).toHaveFocus())
  })

  it('un 400 con jobs.0.durationMinutes pinta el error de duración del servicio', async () => {
    const { user, submit, onSubmit, pickVehicle } = setup(FILLED)
    onSubmit.mockRejectedValue(badRequest([{ field: 'jobs.0.durationMinutes', message: 'Mínimo 5' }]))
    await pickVehicle()
    await submit()
    await user.click(await screen.findByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Mínimo 5')).toBeInTheDocument()
  })

  it('un 400 con errors[{field:"title"}]: onServerError con el mensaje y ningún campo marcado', async () => {
    const { user, submit, onSubmit, onServerError, service, pickVehicle } = setup(FILLED)
    onSubmit.mockRejectedValue(badRequest([{ field: 'title', message: 'Máximo 200 caracteres' }]))
    await pickVehicle()
    await submit()
    await user.click(await screen.findByRole('button', { name: 'Continuar' }))
    await waitFor(() => expect(onServerError).toHaveBeenLastCalledWith('Máximo 200 caracteres'))
    expect(service()).not.toHaveAttribute('aria-invalid')
  })

  it('sin onServerError, el error sin campo se pinta en el propio formulario con role="alert"', async () => {
    const { user, submit, onSubmit, pickVehicle } = setup({ ...FILLED, onServerError: undefined })
    onSubmit.mockRejectedValue(new ApiError('Error interno', 500))
    await pickVehicle()
    await submit()
    await user.click(await screen.findByRole('button', { name: 'Continuar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')
  })
})
