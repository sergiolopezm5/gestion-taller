// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CreateVehicleForm } from '@/features/vehicles/components/create-vehicle-form'
import type { Customer } from '@/features/customers/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const createVehicleRequest = vi.fn()
const updateVehicleRequest = vi.fn()
vi.mock('@/features/vehicles/api/vehicles-api', () => ({
  createVehicleRequest: (...args: unknown[]) => createVehicleRequest(...args),
  updateVehicleRequest: (...args: unknown[]) => updateVehicleRequest(...args),
  lookupVehiclePlateRequest: vi.fn(),
}))
vi.mock('@/features/settings/api/settings-api', () => ({ getSettingsRequest: async () => ({}) }))

const CUSTOMER = { id: 'c1', name: 'Ana', phone: null, email: null } as unknown as Customer

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup(props: Partial<React.ComponentProps<typeof CreateVehicleForm>> = {}) {
  const onErrorMessageChange = vi.fn()
  const onSuccess = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <CreateVehicleForm
          customers={[CUSTOMER]}
          initialCustomerId="c1"
          onSuccess={onSuccess}
          onErrorMessageChange={onErrorMessageChange}
          {...props}
        />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    user,
    onSuccess,
    onErrorMessageChange,
    plate: screen.getByLabelText(/^Matrícula/),
    vin: screen.getByLabelText(/Bastidor/),
    year: screen.getByLabelText('Año'),
    notes: screen.getByLabelText('Observaciones'),
    km: screen.getByLabelText('Km actuales'),
    submit: () => user.click(screen.getByRole('button', { name: 'Crear vehículo' })),
  }
}

beforeEach(() => {
  createVehicleRequest.mockReset()
  updateVehicleRequest.mockReset()
})

describe('CreateVehicleForm (T-0059)', () => {
  it('salir de la matrícula vacía: «Obligatorio»; con 2 caracteres: «Mínimo 4 caracteres»', async () => {
    const { user, plate } = setup()
    await user.click(plate)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(plate).toHaveAttribute('aria-invalid', 'true')
    await user.type(plate, 'ab')
    await user.tab()
    expect(await screen.findByText('Mínimo 4 caracteres')).toBeInTheDocument()
  })

  it('la matrícula se escribe en mayúsculas', async () => {
    const { user, plate } = setup()
    await user.type(plate, '1234abc')
    expect(plate).toHaveValue('1234ABC')
  })

  it('año fuera de rango y decimal: errores al salir del campo', async () => {
    const { user, year } = setup()
    await user.type(year, '1700')
    await user.tab()
    expect(await screen.findByText('Mínimo 1886')).toBeInTheDocument()
    await user.clear(year)
    await user.type(year, String(new Date().getFullYear() + 5))
    await user.tab()
    expect(await screen.findByText(`Máximo ${new Date().getFullYear() + 1}`)).toBeInTheDocument()
  })

  it('km negativos: error en su campo', async () => {
    const { user, km } = setup()
    await user.type(km, '-1')
    await user.tab()
    expect(await screen.findByText('Mínimo 0')).toBeInTheDocument()
  })

  it('enviar con matrícula vacía y km mal: foco en la matrícula (primero del DOM) y no se envía', async () => {
    const { user, plate, km, submit } = setup()
    await user.type(km, '-1')
    await submit()
    await waitFor(() => expect(plate).toHaveFocus())
    expect(km).toHaveAttribute('aria-invalid', 'true')
    expect(createVehicleRequest).not.toHaveBeenCalled()
  })

  it('con solo el año mal, el foco va al año', async () => {
    const { user, plate, year, submit } = setup()
    await user.type(plate, '1234ABC')
    await user.type(year, '1700')
    await submit()
    await waitFor(() => expect(year).toHaveFocus())
  })

  it('sin cliente elegido: «Selecciona un cliente» y no se envía', async () => {
    const { user, plate, submit } = setup({ initialCustomerId: undefined })
    await user.type(plate, '1234ABC')
    await submit()
    expect(await screen.findByText('Selecciona un cliente')).toBeInTheDocument()
    expect(createVehicleRequest).not.toHaveBeenCalled()
  })

  it('maxLength y contador: matrícula 20, VIN 40, observaciones 2000', async () => {
    const { user, plate, vin, notes } = setup()
    expect(plate).toHaveAttribute('maxLength', '20')
    expect(vin).toHaveAttribute('maxLength', '40')
    expect(notes).toHaveAttribute('maxLength', '2000')
    expect(screen.getByLabelText('Marca')).toHaveAttribute('maxLength', '60')
    expect(screen.getByLabelText('Color')).toHaveAttribute('maxLength', '40')
    await user.click(plate)
    await user.paste('a'.repeat(30))
    expect((plate as HTMLInputElement).value).toHaveLength(20)
    expect(screen.getByText('20/20')).toBeInTheDocument()
    await user.click(vin)
    await user.paste('v'.repeat(50))
    expect((vin as HTMLInputElement).value).toHaveLength(40)
    expect(screen.getByText('40/40')).toBeInTheDocument()
  })

  it('un 400 con errors[{field:"plate"}] acaba bajo la matrícula, sin banner y con foco', async () => {
    createVehicleRequest.mockRejectedValue(badRequest([{ field: 'plate', message: 'Matrícula ya registrada' }]))
    const { user, plate, onErrorMessageChange, submit } = setup()
    await user.type(plate, '1234ABC')
    await submit()
    expect(await screen.findByText('Matrícula ya registrada')).toBeInTheDocument()
    expect(plate).toHaveAttribute('aria-invalid', 'true')
    expect(onErrorMessageChange).toHaveBeenLastCalledWith(undefined)
    await waitFor(() => expect(plate).toHaveFocus())
  })

  it('un 400 con un campo del DTO que no está en el formulario va al banner', async () => {
    createVehicleRequest.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { user, plate, onErrorMessageChange, submit } = setup()
    await user.type(plate, '1234ABC')
    await submit()
    await waitFor(() => expect(onErrorMessageChange).toHaveBeenLastCalledWith('No permitido'))
  })

  it('envío correcto: cuerpo con números, sin textos vacíos, y customerId', async () => {
    createVehicleRequest.mockResolvedValue({ id: 'v1' })
    const { user, plate, year, onSuccess, submit } = setup()
    await user.type(plate, ' 1234abc ')
    await user.type(year, '2020')
    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ id: 'v1' }))
    const body = createVehicleRequest.mock.calls[0][0]
    expect(body).toMatchObject({ customerId: 'c1', plate: '1234ABC', year: 2020 })
    expect(body.brand).toBeUndefined()
    expect(body.currentKm).toBeUndefined()
  })
})
