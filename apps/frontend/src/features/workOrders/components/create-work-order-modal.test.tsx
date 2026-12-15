// @vitest-environment jsdom
import { useEffect, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Vehicle } from '@/features/vehicles/model/types'
import { CreateWorkOrderForm } from '@/features/workOrders/components/create-work-order-form'
import {
  useCreateWorkOrderForm,
  type CreateWorkOrderFormState,
} from '@/features/workOrders/hooks/use-create-work-order-form'
import { setMobileViewport } from '@/test/setup'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { FormModal } from '@/shared/ui/form-modal'

vi.mock('@/features/auth/model/auth-store', async () => (await import('@/test/auth-mock')).authStoreMock())

const createWorkOrderRequest = vi.fn()
vi.mock('@/features/workOrders/api/work-orders-api', () => ({
  createWorkOrderRequest: (...args: unknown[]) => createWorkOrderRequest(...args),
}))
vi.mock('@/features/serviceTemplates/api/service-templates-api', () => ({ getServiceTemplatesRequest: async () => [] }))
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

const VEHICLES = [{ id: 'v1', plate: 'ABC1234', brand: 'Seat', model: 'Ibiza', customerId: null }] as unknown as Vehicle[]

const probe: { state?: CreateWorkOrderFormState } = {}
let release: (() => void) | null = null

/** Hace de WorkflowPage: el estado vive por encima del modal. `onCreated` espera a `release()`. */
function Page({ holdCreated = false }: { holdCreated?: boolean }) {
  const [open, setOpen] = useState(true)
  const state = useCreateWorkOrderForm({
    open,
    formId: 'create-wo',
    onCreated: async () => {
      if (holdCreated) await new Promise<void>((resolve) => (release = resolve))
      setOpen(false)
    },
  })
  useEffect(() => {
    probe.state = state
  })
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir OT
      </button>
      <FormModal
        open={open}
        onOpenChange={setOpen}
        title="Nueva orden de trabajo"
        description="Prueba"
        formId="create-wo"
        submitLabel="Crear OT"
        isSubmitting={state.isSaving}
        errorMessage={state.serverMessage}
        isDirty={state.form.formState.isDirty}
        guardNavigation
      >
        <CreateWorkOrderForm state={state} customers={[]} vehicles={VEHICLES} hideSubmitButton />
      </FormModal>
    </>
  )
}

function setup(props: { holdCreated?: boolean } = {}) {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <Page {...props} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { user }
}

/** Orden en el formulario: primero el selector de vehículo, después el de cliente. */
const vehiclePicker = () => screen.getAllByRole('button', { name: /Sin asignar por ahora/ })[0]
const customerPicker = () => screen.getAllByRole('button', { name: /Sin asignar por ahora/ })[1]
const dialog = () => screen.findByRole('dialog', { name: 'Nueva orden de trabajo' })

beforeEach(() => {
  createWorkOrderRequest.mockReset()
  release = null
})
afterEach(() => setMobileViewport(false))

describe('«Nueva OT» en su modal (T-0079)', () => {
  it('girar el móvil con el modal abierto no pierde título, km, notas ni firma', async () => {
    const { user } = setup()
    await dialog()
    await user.type(screen.getByLabelText(/Título/), 'Embrague')
    await user.type(screen.getByLabelText('Kilometraje'), '120000')
    await user.type(screen.getByLabelText('Notas'), 'Ruido al arrancar')
    await user.click(screen.getByRole('button', { name: 'Firmar' }))
    expect(screen.getByTestId('firma')).toHaveTextContent('FIRMA')

    act(() => setMobileViewport(true))

    expect(screen.getByLabelText(/Título/)).toHaveValue('Embrague')
    expect(screen.getByLabelText('Kilometraje')).toHaveValue(120000)
    expect(screen.getByLabelText('Notas')).toHaveValue('Ruido al arrancar')
    expect(screen.getByTestId('firma')).toHaveTextContent('FIRMA')
  })

  it.each([
    ['escritorio', false],
    ['móvil', true],
  ])('elegir un vehículo de la lista (sin escribir) marca cambios: cerrar pide confirmar (%s)', async (_n, mobile) => {
    setMobileViewport(mobile)
    const { user } = setup()
    await dialog()
    await user.click(vehiclePicker())
    await user.click(await screen.findByRole('button', { name: /ABC1234/ }))
    await user.click(screen.getByRole('button', { name: mobile ? 'Cerrar' : 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
  })

  it.each([
    ['escritorio', false],
    ['móvil', true],
  ])('firmar (sin escribir texto) marca cambios: Cancelar pide confirmar (%s)', async (_n, mobile) => {
    setMobileViewport(mobile)
    const { user } = setup()
    await dialog()
    await user.click(screen.getByRole('button', { name: 'Firmar' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
  })

  it('sin tocar nada, Cancelar cierra sin preguntar', async () => {
    const { user } = setup()
    await dialog()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nueva orden de trabajo' })).not.toBeInTheDocument())
    expect(screen.queryByText('¿Descartar cambios?')).not.toBeInTheDocument()
  })

  it('la búsqueda de vehículo (matrícula temporal) se queda en 20 caracteres', async () => {
    const { user } = setup()
    await dialog()
    await user.click(vehiclePicker())
    const search = await screen.findByPlaceholderText('Buscar vehículo...')
    expect(search).toHaveAttribute('maxLength', '20')
    await user.click(search)
    await user.paste('X'.repeat(25))
    expect(search).toHaveValue('X'.repeat(20))
  })

  it('el teléfono temporal del cliente admite 50 caracteres y la búsqueda de cliente 200', async () => {
    const { user } = setup()
    await dialog()
    // Los dos selectores («Sin asignar por ahora» el de vehículo y «Sin asignar» el de cliente).
    await user.click(customerPicker())
    const search = await screen.findByPlaceholderText('Buscar cliente...')
    expect(search).toHaveAttribute('maxLength', '200')
    await user.type(search, 'Cliente nuevo')
    const phone = await screen.findByLabelText('Teléfono temporal (opcional)')
    expect(phone).toHaveAttribute('maxLength', '50')
  })

  it('una matrícula temporal demasiado larga (valor sin control) se ve junto al picker y enfoca el selector', async () => {
    const { user } = setup()
    await dialog()
    act(() => probe.state!.form.setValue('vehiclePlateText', 'M'.repeat(25), { shouldDirty: true }))
    await user.click(screen.getByRole('button', { name: 'Crear OT' }))
    const form = document.getElementById('create-wo')!
    const message = await within(form).findByText(/20 caracteres/)
    expect(message).toBeInTheDocument()
    await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-invalid', 'true'))
    expect(createWorkOrderRequest).not.toHaveBeenCalled()
  })
})

describe('crear con éxito (T-0079)', () => {
  it('mientras guarda se ve lo escrito con «Guardando...»; al terminar se cierra; al reabrir está vacío', async () => {
    createWorkOrderRequest.mockResolvedValue({ id: 'w1' })
    const { user } = setup({ holdCreated: true })
    await dialog()
    await user.type(screen.getByLabelText(/Título/), 'Embrague')
    await user.type(screen.getByLabelText('Kilometraje'), '1000')
    await user.click(screen.getByRole('button', { name: 'Crear OT' }))

    // Respuesta recibida y refrescando listas (onCreated pendiente): el formulario sigue completo.
    await waitFor(() => expect(release).not.toBeNull())
    expect(screen.getByRole('button', { name: 'Guardando...' })).toBeDisabled()
    expect(screen.getByLabelText(/Título/)).toHaveValue('Embrague')
    expect(screen.getByLabelText('Kilometraje')).toHaveValue(1000)

    await act(async () => release?.())
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nueva orden de trabajo' })).not.toBeInTheDocument())
    expect(createWorkOrderRequest).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Abrir OT' }))
    await dialog()
    expect(screen.getByLabelText(/Título/)).toHaveValue('')
    expect(screen.getByLabelText('Kilometraje')).toHaveValue(null)
    expect(screen.getByTestId('firma')).toHaveTextContent('')
    expect(screen.getByRole('button', { name: 'Crear OT' })).toBeEnabled()
  })

  it('si el servidor rechaza, el formulario conserva lo escrito y deja de «Guardar»', async () => {
    createWorkOrderRequest.mockRejectedValue(new Error('caído'))
    const { user } = setup()
    await dialog()
    await user.type(screen.getByLabelText(/Título/), 'Embrague')
    await user.click(screen.getByRole('button', { name: 'Crear OT' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear OT' })).toBeEnabled())
    expect(screen.getByLabelText(/Título/)).toHaveValue('Embrague')
    expect(screen.getByRole('dialog', { name: 'Nueva orden de trabajo' })).toBeInTheDocument()
  })
})
