// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SlotPlannerDialog } from '@/features/planning/components/slot-planner-dialog'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const createSlot = vi.fn()
vi.mock('@/features/planning/hooks/use-planning', () => ({
  useCapacityResources: () => ({ data: undefined }),
  useCreateWorkSlot: () => ({ mutateAsync: (...args: unknown[]) => createSlot(...args), isPending: false }),
  useUpdateWorkSlot: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('@/features/planning/hooks/use-visit-conflicts', () => ({
  useVisitConflicts: () => ({ conflictsFor: () => [], endFor: () => null, blocking: [], isChecking: false }),
}))
vi.mock('@/features/planning/components/day-planner', () => ({ DayPlanner: () => null }))
vi.mock('@/features/planning/components/visit-owner-context', () => ({ VisitOwnerContext: () => null }))

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup() {
  const onOpenChange = vi.fn()
  const onSaved = vi.fn()
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <SlotPlannerDialog target={{ mode: 'create', workOrderId: 'wo1', label: 'Reparación' }} onOpenChange={onOpenChange} onSaved={onSaved} />
    </AppAlertProvider>,
  )
  return {
    user,
    onOpenChange,
    onSaved,
    label: () => screen.getByLabelText('Nombre de la visita 1'),
    date: () => screen.getByLabelText('Día de la visita 1'),
    save: () => user.click(screen.getByRole('button', { name: 'Guardar' })),
  }
}

beforeEach(() => {
  createSlot.mockReset()
  createSlot.mockResolvedValue({ warnings: [] })
})

describe('SlotPlannerDialog (T-0059)', () => {
  it('regresión ruta de array: al salir del nombre vacío se marca visits.0.label (error y aria-invalid en el nombre)', async () => {
    const { user, label } = setup()
    await user.clear(label())
    await user.tab()
    expect(await screen.findByText('Ponle un nombre (p. ej. "Reparación").')).toBeInTheDocument()
    expect(label()).toHaveAttribute('aria-invalid', 'true')
  })

  it('al volver a escribir el nombre, el error desaparece', async () => {
    const { user, label } = setup()
    await user.clear(label())
    await user.tab()
    await screen.findByText('Ponle un nombre (p. ej. "Reparación").')
    await user.type(label(), 'Frenos')
    await user.tab()
    await waitFor(() => expect(label()).not.toHaveAttribute('aria-invalid'))
  })

  it('el botón Guardar solo se activa con fecha; sin nombre, enviar da el foco al nombre y no guarda', async () => {
    const { user, label, date, save } = setup()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    fireEvent.change(date(), { target: { value: '2026-12-20' } })
    await user.clear(label())
    await save()
    await waitFor(() => expect(label()).toHaveFocus())
    expect(createSlot).not.toHaveBeenCalled()
  })

  it('maxLength y contador del nombre: 200', async () => {
    const { user, label } = setup()
    expect(label()).toHaveAttribute('maxLength', '200')
    await user.clear(label())
    await user.paste('a'.repeat(230))
    expect((label() as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
  })

  it('un 400 con label (ruta plana del slot) acaba en el nombre de la visita (single → visits.0.label)', async () => {
    createSlot.mockRejectedValue(badRequest([{ field: 'label', message: 'Nombre no válido' }]))
    const { date, save, label } = setup()
    fireEvent.change(date(), { target: { value: '2026-12-20' } })
    await save()
    expect(await screen.findByText('Nombre no válido')).toBeInTheDocument()
    expect(label()).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(label()).toHaveFocus())
  })

  it('un 400 con durationMinutes acaba en la visita (visits.0) y con un campo desconocido va al banner', async () => {
    createSlot.mockRejectedValue(
      badRequest([
        { field: 'durationMinutes', message: 'Duración no válida' },
        { field: 'tenantId', message: 'No permitido' },
      ]),
    )
    const { date, save } = setup()
    fireEvent.change(date(), { target: { value: '2026-12-20' } })
    await save()
    expect(await screen.findByText('Duración no válida')).toBeInTheDocument()
    expect(await screen.findByText('No permitido')).toBeInTheDocument()
  })

  it('«Descartar cambios» sale de isDirty: sin tocar cierra; al elegir un día pregunta', async () => {
    const { user, onOpenChange, date } = setup()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    onOpenChange.mockClear()
    fireEvent.change(date(), { target: { value: '2026-12-20' } })
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
  })

  it('envío correcto: manda el nombre recortado y el día, y avisa con onSaved', async () => {
    const { user, label, date, save, onSaved } = setup()
    await user.clear(label())
    await user.type(label(), '  Frenos ')
    fireEvent.change(date(), { target: { value: '2026-12-20' } })
    await save()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(createSlot.mock.calls[0][0]).toMatchObject({ label: 'Frenos', scheduledDate: '2026-12-20', workOrderId: 'wo1' })
  })
})
