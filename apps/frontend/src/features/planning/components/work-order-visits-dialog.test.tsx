// @vitest-environment jsdom
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkOrderVisitsDialog } from '@/features/planning/components/work-order-visits-dialog'
import type { WorkSlot } from '@/features/planning/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const sync = vi.fn()
const slots: WorkSlot[] = [
  { id: 's1', label: 'Diagnosis', durationMinutes: 60, requiresBay: false, startAt: null, scheduledDate: null, status: 'PLANNED', notes: null } as unknown as WorkSlot,
  { id: 's2', label: 'Reparación', durationMinutes: 120, requiresBay: false, startAt: null, scheduledDate: null, status: 'PLANNED', notes: null } as unknown as WorkSlot,
]

vi.mock('@/features/planning/hooks/use-planning', () => ({
  useCapacityResources: () => ({ data: undefined }),
  useWorkOrderSlots: () => ({ data: slots }),
  useSyncWorkOrderSlots: () => ({ mutateAsync: (...args: unknown[]) => sync(...args), isPending: false }),
}))
vi.mock('@/features/planning/hooks/use-visit-conflicts', () => ({
  useVisitConflicts: () => ({ conflictsFor: () => [], endFor: () => null, blocking: [], isChecking: false }),
}))
vi.mock('@/features/planning/components/day-planner', () => ({ DayPlanner: () => null }))

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

function setup() {
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <WorkOrderVisitsDialog workOrderId="wo1" onOpenChange={onOpenChange} />
    </AppAlertProvider>,
  )
  return {
    user,
    onOpenChange,
    label: (n: number) => screen.getByLabelText(`Nombre de la visita ${n}`),
    save: () => user.click(screen.getByRole('button', { name: 'Guardar visitas' })),
  }
}

beforeEach(() => {
  sync.mockReset()
  sync.mockResolvedValue({ warnings: [] })
})

describe('WorkOrderVisitsDialog (T-0059)', () => {
  it('nombre: maxLength 200 y contador N/200', async () => {
    const { user, label } = setup()
    const first = await waitFor(() => label(1))
    expect(first).toHaveAttribute('maxLength', '200')
    await user.clear(first)
    await user.paste('a'.repeat(250))
    expect((first as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
  })

  it('«Descartar cambios» sale de form.formState.isDirty: sin cambios cierra; tras editar pregunta; si se deshace, cierra', async () => {
    const { user, onOpenChange, label } = setup()
    await waitFor(() => label(1))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    onOpenChange.mockClear()

    await user.type(label(1), 'x')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
    await user.click(screen.getAllByRole('button', { name: 'Cancelar' }).at(-1)!)

    // Volver al valor original deja el formulario limpio: ya no pregunta.
    await user.type(label(1), '{backspace}')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('duración de 2 minutos en la visita 2: error en la fila al guardar, no se guarda y el foco va a su campo', async () => {
    const { save } = setup()
    await waitFor(() => screen.getByLabelText('Nombre de la visita 2'))
    fireEvent.change(screen.getByLabelText('Horas · Duración de la visita 2'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Minutos · Duración de la visita 2'), { target: { value: '2' } })
    await save()
    expect(await screen.findByText('La duración mínima es de 5 minutos.')).toBeInTheDocument()
    expect(sync).not.toHaveBeenCalled()
    // El primer campo marcado del DOM es el de horas.
    await waitFor(() => expect(screen.getByLabelText('Horas · Duración de la visita 2')).toHaveFocus())
  })

  it('un 400 con slots.1.label acaba en el nombre de la visita 2 (fieldMap slots.i.label→visits.i.label)', async () => {
    sync.mockRejectedValue(badRequest([{ field: 'slots.1.label', message: 'Nombre no válido' }]))
    const { save, label } = setup()
    await waitFor(() => label(2))
    await save()
    expect(await screen.findByText('Nombre no válido')).toBeInTheDocument()
    expect(label(2)).toHaveAttribute('aria-invalid', 'true')
    expect(label(1)).not.toHaveAttribute('aria-invalid')
    await waitFor(() => expect(label(2)).toHaveFocus())
  })

  it('un 400 con slots.0.durationMinutes acaba en la fila 1 (visits.0)', async () => {
    sync.mockRejectedValue(badRequest([{ field: 'slots.0.durationMinutes', message: 'Duración no válida' }]))
    const { save, label } = setup()
    await waitFor(() => label(1))
    await save()
    expect(await screen.findByText('Duración no válida')).toBeInTheDocument()
  })

  it('un 400 sin ruta de visita (tenantId) va al banner de error', async () => {
    sync.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { save, label } = setup()
    await waitFor(() => label(1))
    await save()
    expect(await screen.findByRole('alert')).toHaveTextContent('No permitido')
  })

  it('envío correcto: manda las dos visitas con su nombre y cierra', async () => {
    const { save, label, onOpenChange } = setup()
    await waitFor(() => label(1))
    await save()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(sync.mock.calls[0][0].slots).toHaveLength(2)
    expect(sync.mock.calls[0][0].slots[0]).toMatchObject({ id: 's1', label: 'Diagnosis' })
  })
})
