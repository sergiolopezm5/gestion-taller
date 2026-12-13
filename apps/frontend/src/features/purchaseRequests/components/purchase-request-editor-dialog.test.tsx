// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PurchaseRequestEditorDialog } from '@/features/purchaseRequests/components/purchase-request-editor-dialog'
import type { PurchaseRequest } from '@/features/purchaseRequests/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { setMobileViewport } from '@/test/setup'

const createRequest = vi.fn()
const updateRequest = vi.fn()
vi.mock('@/features/purchaseRequests/api/purchase-requests-api', () => ({
  createPurchaseRequestRequest: (...args: unknown[]) => createRequest(...args),
  updatePurchaseRequestRequest: (...args: unknown[]) => updateRequest(...args),
}))
vi.mock('@/features/inventory/api/inventory-api', () => ({
  getInventorySearchRequest: async () => [],
  getInventoryRequest: async () => [],
}))

const existing = {
  id: 'pr1',
  workOrderId: null,
  vehicleId: null,
  notes: null,
  lines: [
    { id: 'l1', materialId: null, description: 'Filtro de aceite', estimatedReference: 'F-1', quantity: '2', orderedQuantity: '0', notes: null },
    { id: 'l2', materialId: null, description: 'Pastillas', estimatedReference: null, quantity: '1', orderedQuantity: '0', notes: null },
  ],
} as unknown as PurchaseRequest

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup(request: PurchaseRequest | null = existing) {
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <PurchaseRequestEditorDialog open canWrite request={request} onOpenChange={onOpenChange} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    user,
    onOpenChange,
    submit: () => user.click(screen.getByRole('button', { name: request ? 'Guardar cambios' : 'Crear solicitud' })),
  }
}

const failWith = (error: unknown) =>
  updateRequest.mockImplementation(async () => {
    throw error
  })

beforeEach(() => {
  createRequest.mockReset()
  updateRequest.mockReset()
  updateRequest.mockResolvedValue({ id: 'pr1', workOrderId: null })
  createRequest.mockResolvedValue({ id: 'pr2', workOrderId: null })
  setMobileViewport(false)
})

describe('PurchaseRequestEditorDialog (T-0060)', () => {
  it('sin líneas: no se envía y se avisa de que falta un material', async () => {
    const { user, submit } = setup(null)
    await submit()
    expect(await screen.findByText('Añade al menos un material')).toBeInTheDocument()
    expect(createRequest).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Añadir Material' }))
    expect(screen.getByLabelText('Notas de la línea')).toBeInTheDocument()
  })

  it('contadores y maxLength: notas 2000, material 200, referencia 60, nota de línea 2000', async () => {
    const { user } = setup()
    const notes = screen.getByLabelText('Notas')
    expect(notes).toHaveAttribute('maxLength', '2000')
    expect(screen.getByText('0/2000')).toBeInTheDocument()
    await user.click(notes)
    await user.paste('a'.repeat(2100))
    expect((notes as HTMLTextAreaElement).value).toHaveLength(2000)
    expect(screen.getByText('2000/2000')).toBeInTheDocument()
    const description = screen.getAllByDisplayValue('Filtro de aceite')[0]
    expect(description).toHaveAttribute('maxLength', '200')
    expect(screen.getByDisplayValue('F-1')).toHaveAttribute('maxLength', '60')
    expect(screen.getAllByLabelText('Notas de la línea')[0]).toHaveAttribute('maxLength', '2000')
  })

  it('descripción vacía: error al salir del campo y solo en esa fila', async () => {
    const { user } = setup()
    const description = screen.getAllByDisplayValue('Filtro de aceite')[0]
    await user.clear(description)
    await user.tab()
    await waitFor(() => expect(description).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getByDisplayValue('Pastillas')).not.toHaveAttribute('aria-invalid')
  })

  it('cantidad «abc» en la segunda fila: foco en esa fila al enviar y no se envía', async () => {
    const { user, submit } = setup()
    const quantities = screen.getAllByLabelText('Cantidad')
    await user.clear(quantities[1])
    await user.type(quantities[1], 'abc')
    await submit()
    await waitFor(() => expect(quantities[1]).toHaveFocus())
    expect(quantities[1]).toHaveAttribute('aria-invalid', 'true')
    expect(quantities[0]).not.toHaveAttribute('aria-invalid')
    expect(updateRequest).not.toHaveBeenCalled()
  })

  it('primera fila con error gana el foco aunque haya otra después', async () => {
    const { user, submit } = setup()
    await user.clear(screen.getAllByDisplayValue('Pastillas')[0])
    await user.clear(screen.getAllByDisplayValue('Filtro de aceite')[0])
    await submit()
    const invalid = document.querySelectorAll('[aria-invalid="true"]')
    expect(invalid).toHaveLength(2)
    await waitFor(() => expect(invalid[0]).toHaveFocus())
  })

  it('un 400 con lines.1.description acaba en la descripción de su fila', async () => {
    failWith(badRequest([{ field: 'lines.1.description', message: 'La descripción es demasiado larga' }]))
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('La descripción es demasiado larga')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Pastillas')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getAllByDisplayValue('Filtro de aceite')[0]).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByRole('alert', { name: /demasiado/ })).toBeNull()
    await waitFor(() => expect(screen.getByDisplayValue('Pastillas')).toHaveFocus())
  })

  it('un 400 con notes acaba en las notas del documento', async () => {
    failWith(badRequest([{ field: 'notes', message: 'Notas demasiado largas' }]))
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('Notas demasiado largas')).toBeInTheDocument()
    expect(screen.getByLabelText('Notas')).toHaveAttribute('aria-invalid', 'true')
  })

  it('un campo desconocido (lines.0.materialName) cae en el banner y no marca ninguna fila', async () => {
    failWith(badRequest([{ field: 'lines.0.materialName', message: 'Nombre de material inválido' }]))
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('Nombre de material inválido')).toBeInTheDocument()
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0)
  })

  it('al guardar solo se manda lo escrito: líneas con id y referencia vacía como undefined', async () => {
    const { submit } = setup()
    await submit()
    await waitFor(() => expect(updateRequest).toHaveBeenCalledTimes(1))
    const [id, payload] = updateRequest.mock.calls[0] as [string, { lines: Array<Record<string, unknown>> }]
    expect(id).toBe('pr1')
    expect(payload.lines[0]).toMatchObject({ id: 'l1', description: 'Filtro de aceite', quantity: '2' })
    expect(payload.lines[1].estimatedReference).toBeUndefined()
  })

  it('móvil: guardar una línea nueva vacía en el panel marca la descripción y no la cierra', async () => {
    setMobileViewport(true)
    const { user } = setup(null)
    await user.click(screen.getByRole('button', { name: /Añadir material/i }))
    const dialogs = await screen.findAllByRole('dialog')
    const drawer = dialogs[dialogs.length - 1]
    fireEvent.click(screen.getByRole('button', { name: 'Añadir', hidden: true }))
    const description = await within(drawer).findByLabelText(/Material \/ descripción/)
    await waitFor(() => expect(description).toHaveAttribute('aria-invalid', 'true'))
    await waitFor(() => expect(description).toHaveFocus())
    setMobileViewport(false)
  })
})
