// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ServiceEditorDialog } from '@/features/workOrderServices/components/service-editor-dialog'
import { createWorkOrderServiceRequest } from '@/features/workOrderServices/api/work-order-services-api'
import { ApiError } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

vi.mock('@/features/workOrderServices/api/work-order-services-api', () => ({
  createWorkOrderServiceRequest: vi.fn(),
  updateWorkOrderServiceRequest: vi.fn(),
}))
vi.mock('@/features/timeEntries/components/service-time-entries-section', () => ({ ServiceTimeEntriesSection: () => null }))

const create = vi.mocked(createWorkOrderServiceRequest)

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup() {
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={queryClient}>
      <AppAlertProvider>
        <ServiceEditorDialog open onOpenChange={onOpenChange} workOrderId="wo1" service={null} servicesCount={2} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    user,
    onOpenChange,
    name: screen.getByLabelText(/^Nombre/),
    description: screen.getByLabelText('Descripción'),
    note: screen.getByLabelText('Nota'),
    minutes: screen.getByLabelText('Min. estimados'),
    submit: () => user.click(screen.getByRole('button', { name: 'Crear servicio' })),
  }
}

beforeEach(() => {
  create.mockReset()
})
afterEach(() => queryClient.clear())

describe('ServiceEditorDialog (T-0059)', () => {
  it('salir del nombre vacío: «Obligatorio» en su campo', async () => {
    const { user, name } = setup()
    await user.click(name)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
  })

  it('enviar con minutos mal y sin nombre: foco en el nombre (primero del DOM) y no se envía', async () => {
    const { user, name, minutes, submit } = setup()
    await user.type(minutes, '{backspace}-5')
    await submit()
    await waitFor(() => expect(name).toHaveFocus())
    expect(minutes).toHaveAttribute('aria-invalid', 'true')
    expect(create).not.toHaveBeenCalled()
  })

  it('con solo los minutos mal, el foco va a los minutos', async () => {
    const { user, name, minutes, submit } = setup()
    await user.type(name, 'Frenos')
    await user.clear(minutes)
    await user.type(minutes, '1.5')
    await submit()
    await waitFor(() => expect(minutes).toHaveFocus())
  })

  it('maxLength y contador: nombre 200, descripción 2000, nota 2000', async () => {
    const { user, name, description, note } = setup()
    expect(name).toHaveAttribute('maxLength', '200')
    expect(description).toHaveAttribute('maxLength', '2000')
    expect(note).toHaveAttribute('maxLength', '2000')
    await user.click(name)
    await user.paste('a'.repeat(260))
    expect((name as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
    await user.click(note)
    await user.paste('n'.repeat(2100))
    expect((note as HTMLTextAreaElement).value).toHaveLength(2000)
    expect(screen.getByText('2000/2000')).toBeInTheDocument()
  })

  it('un 400 con errors[{field:"name"}] acaba bajo el nombre, sin banner, y recupera el foco', async () => {
    create.mockRejectedValue(badRequest([{ field: 'name', message: 'Nombre duplicado' }]))
    const { user, name, submit } = setup()
    await user.type(name, 'Frenos')
    await submit()
    expect(await screen.findByText('Nombre duplicado')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(() => expect(name).toHaveFocus())
  })

  it('un 400 sin campo conocido va al banner del modal', async () => {
    create.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { user, name, submit } = setup()
    await user.type(name, 'Frenos')
    await submit()
    expect(await screen.findByText('No permitido')).toBeInTheDocument()
    expect(name).not.toHaveAttribute('aria-invalid')
  })

  it('envío correcto: cuerpo con número y tags, y cierra el diálogo', async () => {
    create.mockResolvedValue({ id: 's9' } as never)
    const { user, name, onOpenChange, submit } = setup()
    await user.type(name, 'Frenos')
    await user.type(screen.getByLabelText('Tags (separadas por coma)'), 'a, b')
    await submit()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(create.mock.calls[0][1]).toMatchObject({ name: 'Frenos', position: 2, estimatedMinutes: 0, tags: ['a', 'b'] })
  })

  it("«Descartar cambios» sale de form.formState.isDirty: con cambios pregunta; si se deshacen, cierra sin preguntar", async () => {
    const { user, name, onOpenChange } = setup()
    await user.type(name, 'x')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
    await user.click(screen.getAllByRole('button', { name: 'Cancelar' }).at(-1)!)
    await user.clear(name)
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(screen.queryByText('¿Descartar cambios?')).toBeNull()
  })
})
