// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppointmentForm } from '@/features/appointments/components/appointment-form'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import type { Vehicle } from '@/features/vehicles/model/types'
import type { Appointment } from '@/features/appointments/model/types'
import type { WorkSlot } from '@/features/planning/model/types'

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

// T-0070: al editar, la visita sigue a los servicios con un cambio puntual (no un derivado).
function slot(id: string, durationMinutes: number, overrides: Partial<WorkSlot> = {}): WorkSlot {
  const startAt = new Date('2026-12-15T08:00:00').toISOString()
  return {
    id,
    label: 'Revisión',
    startAt,
    endAt: new Date(new Date(startAt).getTime() + durationMinutes * 60_000).toISOString(),
    scheduledDate: null,
    durationMinutes,
    status: 'PLANNED',
    requiresBay: false,
    notes: null,
    mechanic: null,
    bay: null,
    ...overrides,
  } as WorkSlot
}

function appointment(jobMinutes: number[], slots: WorkSlot[]): Appointment {
  return {
    id: 'a1',
    title: 'Revisión',
    notes: null,
    startAt: slots[0]?.startAt ?? '',
    endAt: slots[0]?.endAt ?? '',
    customerId: null,
    vehicleId: 'v1',
    customerContactName: 'Ana',
    status: 'SCHEDULED',
    jobs: jobMinutes.map((durationMinutes, index) => ({
      id: `j${index + 1}`,
      name: `Trabajo ${index + 1}`,
      description: null,
      durationMinutes,
      position: index,
    })),
    slots,
  } as unknown as Appointment
}

function editSetup(initialAppointment: Appointment) {
  const utils = setup({ mode: 'edit', initialAppointment })
  const field = (kind: 'Horas' | 'Minutos', label: string) => screen.getByLabelText(`${kind} · ${label}`) as HTMLInputElement
  const minutesOf = (label: string) => Number(field('Horas', label).value || 0) * 60 + Number(field('Minutos', label).value || 0)
  return {
    ...utils,
    visitMinutes: (n: number) => minutesOf(`Duración de la visita ${n}`),
    async addService(name: string) {
      await utils.user.click(screen.getByRole('button', { name: /Añadir servicio/ }))
      const inputs = screen.getAllByLabelText(/^Servicio \d+$/)
      await utils.user.type(inputs[inputs.length - 1], name)
    },
    async setHours(label: string, hours: string) {
      await utils.user.clear(field('Horas', label))
      if (hours) await utils.user.type(field('Horas', label), hours)
    },
    async setMinutes(label: string, minutes: string) {
      await utils.user.clear(field('Minutos', label))
      if (minutes) await utils.user.type(field('Minutos', label), minutes)
    },
    save: () => utils.user.click(screen.getByRole('button', { name: 'Guardar cambios' })),
  }
}

describe('AppointmentForm al editar: la visita sigue a los servicios (T-0070)', () => {
  it('añadir un servicio de 1 h lleva la visita a 1 h 30, y se guarda con su id', async () => {
    const { addService, visitMinutes, save, onSubmit } = editSetup(appointment([30], [slot('s1', 30)]))
    expect(visitMinutes(1)).toBe(30)
    await addService('Frenos')
    expect(visitMinutes(1)).toBe(90)
    expect(screen.getByText(/Servicios 1 h 30 · Visitas 1 h 30/)).toBeInTheDocument()
    expect(screen.queryByText(/faltan/)).not.toBeInTheDocument()

    await save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect((onSubmit.mock.calls[0][0] as { slots: unknown[] }).slots[0]).toMatchObject({ id: 's1', durationMinutes: 90 })
  })

  it('cambiar el servicio a 2 h lleva la visita a 2 h 30; quitarlo la devuelve a 30 min', async () => {
    const { user, addService, setHours, visitMinutes } = editSetup(appointment([30], [slot('s1', 30)]))
    await addService('Frenos')
    await setHours('Duración del servicio 2', '2')
    expect(visitMinutes(1)).toBe(150)
    await user.click(screen.getByRole('button', { name: 'Eliminar servicio 2' }))
    expect(visitMinutes(1)).toBe(30)
  })

  it('borrar el tiempo de un servicio y volver a escribirlo no arrastra el mínimo de 5 min', async () => {
    const { setMinutes, visitMinutes } = editSetup(appointment([30], [slot('s1', 30)]))
    await setMinutes('Duración del servicio 1', '')
    expect(visitMinutes(1)).toBe(5)
    await setMinutes('Duración del servicio 1', '45')
    expect(visitMinutes(1)).toBe(45)
  })

  it('con la duración de la visita cambiada a mano no la toca y ofrece «Añadir X a la visita 1»', async () => {
    const { user, addService, setMinutes, visitMinutes } = editSetup(appointment([30], [slot('s1', 30)]))
    await setMinutes('Duración de la visita 1', '40')
    await addService('Frenos')
    expect(visitMinutes(1)).toBe(40)
    expect(screen.getByText(/faltan 50 min/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Añadir 50 min a la visita 1' }))
    expect(visitMinutes(1)).toBe(90)
    expect(screen.queryByText(/faltan/)).not.toBeInTheDocument()
  })

  it('«Ajustar a los servicios» también sale al editar y la visita vuelve a seguir a los servicios', async () => {
    const { user, addService, setMinutes, visitMinutes } = editSetup(appointment([30], [slot('s1', 30)]))
    await setMinutes('Duración de la visita 1', '40')
    await user.click(screen.getByRole('button', { name: /Ajustar a los servicios \(30 min\)/ }))
    expect(visitMinutes(1)).toBe(30)
    await addService('Frenos')
    expect(visitMinutes(1)).toBe(90)
  })

  it('una visita empezada no cambia y no se ofrece añadirle tiempo', async () => {
    const { addService, visitMinutes } = editSetup(appointment([30], [slot('s1', 30, { status: 'IN_PROGRESS' })]))
    await addService('Frenos')
    expect(visitMinutes(1)).toBe(30)
    expect(screen.getByText(/faltan 1 h/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Añadir 1 h a la visita/ })).not.toBeInTheDocument()
  })

  it('con dos visitas editables no reparte solo: el botón añade lo que falta a la primera', async () => {
    const later = new Date('2026-12-16T08:00:00').toISOString()
    const { user, addService, visitMinutes } = editSetup(appointment([60], [slot('s1', 30), slot('s2', 30, { startAt: later })]))
    await addService('Frenos')
    expect(visitMinutes(1)).toBe(30)
    expect(visitMinutes(2)).toBe(30)
    await user.click(screen.getByRole('button', { name: 'Añadir 1 h a la visita 1' }))
    expect(visitMinutes(1)).toBe(90)
    expect(visitMinutes(2)).toBe(30)
  })

  it('si sobra tiempo lo avisa y deja quitarlo de la visita que se elija', async () => {
    const later = new Date('2026-12-16T08:00:00').toISOString()
    const { user, visitMinutes } = editSetup(appointment([60], [slot('s1', 60), slot('s2', 30, { startAt: later })]))
    expect(screen.getByText(/sobran 30 min/)).toBeInTheDocument()
    // La segunda no puede bajar de 5 min: solo se le pueden quitar 25.
    expect(screen.getByRole('button', { name: 'Quitar 25 min de la visita 2' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar 30 min de la visita 1' }))
    expect(visitMinutes(1)).toBe(30)
    expect(visitMinutes(2)).toBe(30)
    expect(screen.queryByText(/sobran/)).not.toBeInTheDocument()
  })

  it('abrir y guardar sin tocar nada no cambia la visita, aunque no cuadre con los servicios', async () => {
    const { save, onSubmit, visitMinutes } = editSetup(appointment([60], [slot('s1', 30)]))
    expect(visitMinutes(1)).toBe(30)
    expect(screen.getByText(/faltan 30 min/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Añadir 30 min a la visita 1' })).toBeInTheDocument()
    await save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect((onSubmit.mock.calls[0][0] as { slots: unknown[] }).slots[0]).toMatchObject({ id: 's1', durationMinutes: 30 })
  })
})

describe('AppointmentForm: sin «Añadir descripción» (T-0078, D-428)', () => {
  it('al crear, el servicio no ofrece añadir descripción', () => {
    setup()
    expect(screen.getByLabelText('Servicio 1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Añadir descripción/ })).not.toBeInTheDocument()
  })

  it('al editar, un servicio con descripción la sigue mostrando y editando', () => {
    const base = appointment([30], [slot('s1', 30)])
    const withDescription = { ...base, jobs: [{ ...base.jobs![0], description: 'Revisar frenos' }] } as Appointment
    setup({ mode: 'edit', initialAppointment: withDescription })
    expect(screen.getByLabelText('Descripción del servicio 1')).toHaveValue('Revisar frenos')
    expect(screen.queryByRole('button', { name: /Añadir descripción/ })).not.toBeInTheDocument()
  })
})
