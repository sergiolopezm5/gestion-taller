// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import { CreateWorkOrderForm } from '@/features/workOrders/components/create-work-order-form'
import { useCreateWorkOrderForm } from '@/features/workOrders/hooks/use-create-work-order-form'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

vi.mock('@/features/auth/model/auth-store', async () => (await import('@/test/auth-mock')).authStoreMock())

const createWorkOrderRequest = vi.fn()
vi.mock('@/features/workOrders/api/work-orders-api', () => ({
  createWorkOrderRequest: (...args: unknown[]) => createWorkOrderRequest(...args),
}))
vi.mock('@/features/serviceTemplates/api/service-templates-api', () => ({ getServiceTemplatesRequest: async () => [] }))
vi.mock('@/features/workOrders/components/signature-pad-field', () => ({ SignaturePadField: () => null }))

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

/** El estado vive por encima del formulario (T-0079): el arnés hace de página. */
function Standalone({
  onSuccess,
  onErrorMessageChange,
}: {
  onSuccess: () => void
  onErrorMessageChange: (message?: string) => void
}) {
  const state = useCreateWorkOrderForm({ open: true, formId: 'create-work-order-form', onCreated: onSuccess })
  useEffect(() => onErrorMessageChange(state.serverMessage), [state.serverMessage, onErrorMessageChange])
  return <CreateWorkOrderForm state={state} customers={[]} vehicles={[]} />
}

function setup() {
  const onErrorMessageChange = vi.fn()
  const onSuccess = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <Standalone onSuccess={onSuccess} onErrorMessageChange={onErrorMessageChange} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    user,
    onSuccess,
    onErrorMessageChange,
    title: screen.getByLabelText(/Título/),
    notes: screen.getByLabelText('Notas'),
    km: screen.getByLabelText('Kilometraje'),
    signer: screen.getByLabelText('Nombre del firmante'),
    addJob: () => user.click(screen.getByRole('button', { name: /Añadir servicio/ })),
    submit: () => user.click(screen.getByRole('button', { name: 'Crear orden de trabajo' })),
  }
}

const failWith = (error: unknown) =>
  createWorkOrderRequest.mockImplementation(async () => {
    throw error
  })

beforeEach(() => {
  createWorkOrderRequest.mockReset()
})

describe('CreateWorkOrderForm (T-0059)', () => {
  it('km no entero: error al salir del campo', async () => {
    const { user, km } = setup()
    await user.type(km, '-3')
    await user.tab()
    expect(await screen.findByText('Introduce un número entero igual o mayor que 0')).toBeInTheDocument()
    expect(km).toHaveAttribute('aria-invalid', 'true')
  })

  it('regresión ruta de array: al salir del nombre vacío de un trabajo se marca jobs.0.name (y no otros campos)', async () => {
    const { user, addJob, notes } = setup()
    await addJob()
    const job = screen.getByLabelText('Servicio 1')
    await user.click(job)
    await user.tab()
    await waitFor(() => expect(job).toHaveAttribute('aria-invalid', 'true'))
    expect(notes).not.toHaveAttribute('aria-invalid')
  })

  it('dos trabajos: salir del segundo vacío marca solo el segundo', async () => {
    const { user, addJob } = setup()
    await addJob()
    await user.type(screen.getByLabelText('Servicio 1'), 'Frenos')
    await addJob()
    const second = screen.getByLabelText('Servicio 2')
    await user.click(second)
    await user.tab()
    await waitFor(() => expect(second).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getByLabelText('Servicio 1')).not.toHaveAttribute('aria-invalid')
  })

  it('enviar con km mal y un trabajo sin nombre: foco en el primero del DOM (km) y no se envía', async () => {
    const { user, km, addJob, submit } = setup()
    await user.type(km, '-3')
    await addJob()
    await submit()
    await waitFor(() => expect(km).toHaveFocus())
    expect(screen.getByLabelText('Servicio 1')).toHaveAttribute('aria-invalid', 'true')
    expect(createWorkOrderRequest).not.toHaveBeenCalled()
  })

  it('solo el trabajo mal: foco en el nombre del trabajo', async () => {
    const { addJob, submit } = setup()
    await addJob()
    await submit()
    await waitFor(() => expect(screen.getByLabelText('Servicio 1')).toHaveFocus())
  })

  it('contadores y maxLength: título 120, notas 2000, firmante 200, trabajo 200', async () => {
    const { user, title, notes, signer, addJob } = setup()
    expect(title).toHaveAttribute('maxLength', '120')
    expect(notes).toHaveAttribute('maxLength', '2000')
    expect(signer).toHaveAttribute('maxLength', '200')
    expect(screen.getByText('0/120')).toBeInTheDocument()
    expect(screen.getByText('0/2000')).toBeInTheDocument()
    await user.click(title)
    await user.paste('a'.repeat(150))
    expect((title as HTMLInputElement).value).toHaveLength(120)
    expect(screen.getByText('120/120')).toBeInTheDocument()
    await addJob()
    const job = screen.getByLabelText('Servicio 1')
    expect(job).toHaveAttribute('maxLength', '200')
    await user.click(job)
    await user.paste('b'.repeat(230))
    expect((job as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
  })

  it('un 400 con services.0.name acaba en el nombre del trabajo (fieldMap services→jobs)', async () => {
    failWith(badRequest([{ field: 'services.0.name', message: 'El nombre es demasiado largo' }]))
    const { user, addJob, submit, onErrorMessageChange } = setup()
    await addJob()
    await user.type(screen.getByLabelText('Servicio 1'), 'Frenos')
    await submit()
    expect(await screen.findByText('El nombre es demasiado largo')).toBeInTheDocument()
    expect(screen.getByLabelText('Servicio 1')).toHaveAttribute('aria-invalid', 'true')
    expect(onErrorMessageChange).toHaveBeenLastCalledWith(undefined)
    await waitFor(() => expect(screen.getByLabelText('Servicio 1')).toHaveFocus())
  })

  it('un 400 con services.0.estimatedMinutes se pinta en la duración del trabajo', async () => {
    failWith(badRequest([{ field: 'services.0.estimatedMinutes', message: 'Duración inválida' }]))
    const { user, addJob, submit } = setup()
    await addJob()
    await user.type(screen.getByLabelText('Servicio 1'), 'Frenos')
    await submit()
    expect(await screen.findByText('Duración inválida')).toBeInTheDocument()
  })

  it('un 400 con consentSignature.signerName acaba en el campo del firmante', async () => {
    failWith(badRequest([{ field: 'consentSignature.signerName', message: 'Firmante demasiado largo' }]))
    const { user, signer, submit } = setup()
    await user.type(signer, 'Ana')
    await submit()
    expect(await screen.findByText('Firmante demasiado largo')).toBeInTheDocument()
    expect(signer).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 400 con un campo plano (title) acaba en su campo; uno sin campo (tenantId) va al banner', async () => {
    failWith(
      badRequest([
        { field: 'title', message: 'Título no válido' },
        { field: 'tenantId', message: 'No permitido' },
      ]),
    )
    const { user, title, submit, onErrorMessageChange } = setup()
    await user.type(title, 'x')
    await submit()
    expect(await screen.findByText('Título no válido')).toBeInTheDocument()
    expect(title).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(onErrorMessageChange).toHaveBeenLastCalledWith('No permitido'))
  })

  it('envío correcto: cuerpo sin vacíos y onSuccess', async () => {
    createWorkOrderRequest.mockResolvedValue({ id: 'w1' })
    const { user, title, onSuccess, submit } = setup()
    await user.type(title, '  Embrague ')
    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(createWorkOrderRequest.mock.calls[0][0]).toMatchObject({ title: 'Embrague' })
    expect(createWorkOrderRequest.mock.calls[0][0].notes).toBeUndefined()
  })
})

describe('CreateWorkOrderForm · crear vehículo y cancelar conserva la matrícula (T-0077)', () => {
  it('escribir «1234ABC», crear y cancelar: el selector enseña la matrícula temporal', async () => {
    const { user } = setup()
    // El primer selector «Sin asignar por ahora» es el de vehículo.
    await user.click(screen.getAllByRole('button', { name: /Sin asignar por ahora/ })[0])
    await user.type(await screen.findByPlaceholderText('Buscar vehículo...'), '1234abc')
    await user.click(screen.getByRole('button', { name: 'Nuevo vehículo "1234abc"' }))
    // Sin cliente se pregunta si crear uno: se cancela.
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByRole('button', { name: /Temporal · 1234ABC/ })).toBeInTheDocument()
  })
})

describe('CreateWorkOrderForm: descripción del servicio (T-0078)', () => {
  it('sigue ofreciendo «Añadir descripción» en cada servicio', async () => {
    const { addJob } = setup()
    await addJob()
    expect(screen.getByRole('button', { name: /Añadir descripción/ })).toBeInTheDocument()
  })
})
