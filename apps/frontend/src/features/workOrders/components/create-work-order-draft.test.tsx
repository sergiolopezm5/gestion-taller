// @vitest-environment jsdom
import { useEffect, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CreateWorkOrderForm } from '@/features/workOrders/components/create-work-order-form'
import {
  useCreateWorkOrderForm,
  type CreateWorkOrderFormState,
} from '@/features/workOrders/hooks/use-create-work-order-form'
import { draftKey, unblockDraftWrites } from '@/shared/forms/form-draft-storage'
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

const KEY = draftKey({ tenantId: 't1', userId: 'u1', form: 'work-order-create' })
const probe: { state?: CreateWorkOrderFormState } = {}

/** Hace de WorkflowPage (T-0080): el estado y el borrador viven por encima del modal. */
function Page({ initiallyOpen }: { initiallyOpen: boolean }) {
  const [open, setOpen] = useState(initiallyOpen)
  const state = useCreateWorkOrderForm({ open, formId: 'create-wo', onCreated: () => setOpen(false) })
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
        formId="create-wo"
        submitLabel="Crear OT"
        isSubmitting={state.isSaving}
        errorMessage={state.serverMessage}
        isDirty={state.form.formState.isDirty}
        guardNavigation
        draft={state.draft}
      >
        <CreateWorkOrderForm state={state} customers={[]} vehicles={[]} hideSubmitButton />
      </FormModal>
    </>
  )
}

function mount(initiallyOpen = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <Page initiallyOpen={initiallyOpen} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  unblockDraftWrites()
  createWorkOrderRequest.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('«Nueva OT» con borrador (T-0080)', () => {
  it('rellenar y firmar → desmontar todo → montar ya abierto (F5 o vuelta del login) → se restaura todo, firma incluida', async () => {
    const user = userEvent.setup()
    const first = mount()
    await user.type(screen.getByLabelText(/Título/), 'Embrague')
    await user.type(screen.getByLabelText('Kilometraje'), '120000')
    await user.type(screen.getByLabelText('Notas'), 'Ruido al arrancar')
    await user.click(screen.getByRole('button', { name: 'Firmar' }))
    first.unmount()
    expect(localStorage.getItem(KEY)).toContain('Embrague')

    mount()
    expect(screen.getByLabelText(/Título/)).toHaveValue('Embrague')
    expect(screen.getByLabelText('Kilometraje')).toHaveValue(120000)
    expect(screen.getByLabelText('Notas')).toHaveValue('Ruido al arrancar')
    expect(screen.getByTestId('firma')).toHaveTextContent('data:image/png;base64,FIRMA')
    expect(screen.getByText(/Recuperado el borrador/)).toBeInTheDocument()
  })

  it('lo restaurado se envía bien (la validación sigue viva) y, al crear, el borrador desaparece', async () => {
    createWorkOrderRequest.mockResolvedValue({ id: 'w1' })
    const user = userEvent.setup()
    const first = mount()
    await user.type(screen.getByLabelText(/Título/), 'Embrague')
    await user.click(screen.getByRole('button', { name: 'Firmar' }))
    first.unmount()

    mount()
    await user.click(screen.getByRole('button', { name: 'Crear OT' }))
    await waitFor(() => expect(createWorkOrderRequest).toHaveBeenCalledTimes(1))
    const body = createWorkOrderRequest.mock.calls[0][0] as { title?: string; consentSignature?: { signatureImageDataUrl: string } }
    expect(body.title).toBe('Embrague')
    expect(body.consentSignature?.signatureImageDataUrl).toBe('data:image/png;base64,FIRMA')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('montado ya abierto, un km mal restaurado no se envía (la validación ve los campos)', async () => {
    const user = userEvent.setup()
    const first = mount()
    await user.type(screen.getByLabelText('Kilometraje'), '-5')
    first.unmount()

    mount()
    await user.click(screen.getByRole('button', { name: 'Crear OT' }))
    await waitFor(() => expect(screen.getByLabelText('Kilometraje')).toHaveFocus())
    expect(createWorkOrderRequest).not.toHaveBeenCalled()
  })

  it('«Empezar de cero» borra el borrador y lo que se escribe después se vuelve a guardar', async () => {
    const user = userEvent.setup()
    const first = mount()
    await user.type(screen.getByLabelText(/Título/), 'Embrague')
    first.unmount()

    mount()
    await user.click(screen.getByRole('button', { name: 'Empezar de cero' }))
    const confirmButtons = await screen.findAllByRole('button', { name: /Empezar de cero|Descartar|Borrar/ })
    await user.click(confirmButtons[confirmButtons.length - 1])
    await waitFor(() => expect(screen.getByLabelText(/Título/)).toHaveValue(''))
    expect(localStorage.getItem(KEY)).toBeNull()

    await user.type(screen.getByLabelText(/Título/), 'Frenos')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700))
    })
    expect(localStorage.getItem(KEY)).toContain('Frenos')
  })
})
