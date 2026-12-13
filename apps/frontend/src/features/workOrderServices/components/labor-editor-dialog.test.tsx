// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { ApiError } from '@/shared/api/http-client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryClient } from '@/shared/api/query-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import type { WorkOrderService, WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import * as api from '@/features/workOrderServices/api/work-order-services-api'
import { LaborEditorDialog } from './labor-editor-dialog'

vi.mock('@/features/settings/hooks/use-labor-defaults', () => ({ useDefaultLaborRate: () => '40' }))
vi.mock('@/features/users/api/users-api', () => ({ getAssignableUsersRequest: vi.fn(async () => []) }))
vi.mock('@/features/workOrderServices/api/work-order-services-api', () => ({
  createWorkOrderLaborRequest: vi.fn(async () => ({ id: 'l-new', serviceId: 's-main' })),
  updateWorkOrderLaborRequest: vi.fn(async () => ({ id: 'l1', serviceId: 's-main' })),
  deleteWorkOrderLaborRequest: vi.fn(async () => ({ success: true })),
}))

const principal = { id: 's-main', name: '', isDefault: true } as unknown as WorkOrderService
const brakes = { id: 's-2', name: 'Frenos', isDefault: false } as unknown as WorkOrderService
const labor = {
  id: 'l1',
  serviceId: 's-main',
  name: 'Mano de obra',
  description: null,
  status: 'PENDING',
  mechanicId: null,
  billedMinutes: 60,
  rateSnapshot: '40',
  discountPercent: null,
  tags: [],
} as unknown as WorkOrderServiceLabor

function renderDialog(services: WorkOrderService[], current: WorkOrderServiceLabor | null = null) {
  const onOpenChange = vi.fn()
  render(
    <QueryClientProvider client={queryClient}>
      <AppAlertProvider>
        <LaborEditorDialog
          open
          onOpenChange={onOpenChange}
          workOrderId="wo1"
          services={services}
          labor={current}
        />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { onOpenChange }
}

describe('LaborEditorDialog (T-0054)', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => {
    cleanup()
    queryClient.clear()
  })

  it('alta: nace con «Mano de obra» y no deja crear sin tiempo', async () => {
    renderDialog([principal])
    expect(await screen.findByDisplayValue('Mano de obra')).toBeInTheDocument()
    const submit = screen.getByRole('button', { name: 'Crear M.O.' })
    expect(submit).toBeDisabled()
    expect(screen.getByText('Indica horas o minutos')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('min'), { target: { value: '30' } })
    expect(submit).toBeEnabled()
    fireEvent.click(submit)

    await waitFor(() => expect(api.createWorkOrderLaborRequest).toHaveBeenCalled())
    const payload = vi.mocked(api.createWorkOrderLaborRequest).mock.calls[0][1]
    expect(payload).toMatchObject({ name: 'Mano de obra', billedMinutes: 30 })
    // Con un solo servicio no se elige destino: el backend lo lleva al principal.
    expect(payload).not.toHaveProperty('serviceId')
  })

  it('con un solo servicio no hay selector de servicio; las opciones secundarias van plegadas', async () => {
    renderDialog([principal])
    await screen.findByDisplayValue('Mano de obra')
    expect(screen.queryByText('Servicio')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Más opciones/ })).toBeInTheDocument()
    expect(screen.queryByLabelText('Técnico')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Más opciones/ }))
    expect(screen.getByLabelText('Técnico')).toBeInTheDocument()
  })

  it('con 2 o más servicios, el principal sin nombre se ve como «Servicio principal»', async () => {
    renderDialog([principal, brakes], labor)
    expect(await screen.findByText('Servicio principal')).toBeInTheDocument()
  })

  it('con 2 o más servicios, una M.O. sin servicio está en «General de la OT»', async () => {
    renderDialog([principal, brakes], { ...labor, serviceId: null })
    expect(await screen.findByText('General de la OT')).toBeInTheDocument()
  })

  it('el alta no ofrece «Eliminar»', async () => {
    renderDialog([principal])
    await screen.findByDisplayValue('Mano de obra')
    expect(screen.queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument()
  })

  it('al editar, «Eliminar» pide confirmación, borra y cierra', async () => {
    const { onOpenChange } = renderDialog([principal], labor)
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }))
    // Confirmación: el diálogo de alerta deja accesible solo su propio botón.
    expect(await screen.findByText('¿Eliminar M.O. "Mano de obra"?')).toBeInTheDocument()
    expect(api.deleteWorkOrderLaborRequest).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar' }).at(-1)!)

    await waitFor(() => expect(api.deleteWorkOrderLaborRequest).toHaveBeenCalledWith('wo1', 'l1'))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})


describe('LaborEditorDialog · formulario (T-0059)', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => {
    cleanup()
    queryClient.clear()
  })

  const badRequest = (errors: Array<{ field: string; message: string }>) =>
    new ApiError(errors[0].message, 400, { statusCode: 400, errors })

  it('descuento fuera de rango: «Máximo 100» al salir del campo; con 12.5 el error desaparece', async () => {
    renderDialog([principal])
    const user = userEvent.setup()
    const discount = await screen.findByLabelText('Descuento %')
    await user.type(discount, '150')
    await user.tab()
    expect(await screen.findByText('Máximo 100')).toBeInTheDocument()
    expect(discount).toHaveAttribute('aria-invalid', 'true')
    await user.clear(discount)
    await user.type(discount, '12.5')
    await waitFor(() => expect(discount).not.toHaveAttribute('aria-invalid'))
  })

  it('tarifa negativa: «Mínimo 0»', async () => {
    renderDialog([principal], labor)
    const user = userEvent.setup()
    const rate = await screen.findByLabelText('Tarifa (€/h)')
    await user.clear(rate)
    await user.type(rate, '-5')
    await user.tab()
    expect(await screen.findByText('Mínimo 0')).toBeInTheDocument()
  })

  it('enviar con descuento mal: foco en el descuento y no se envía', async () => {
    renderDialog([principal])
    const user = userEvent.setup()
    fireEvent.change(screen.getByPlaceholderText('min'), { target: { value: '30' } })
    const discount = await screen.findByLabelText('Descuento %')
    await user.type(discount, '150')
    await user.click(screen.getByRole('button', { name: 'Crear M.O.' }))
    await waitFor(() => expect(discount).toHaveFocus())
    expect(api.createWorkOrderLaborRequest).not.toHaveBeenCalled()
  })

  it('con tarifa y descuento mal, el foco va a la tarifa (primero del DOM)', async () => {
    renderDialog([principal])
    const user = userEvent.setup()
    fireEvent.change(screen.getByPlaceholderText('min'), { target: { value: '30' } })
    await user.type(await screen.findByLabelText('Descuento %'), '150')
    const rate = screen.getByLabelText('Tarifa (€/h)')
    await user.clear(rate)
    await user.type(rate, '-5')
    await user.click(screen.getByRole('button', { name: 'Crear M.O.' }))
    await waitFor(() => expect(rate).toHaveFocus())
  })

  it('nombre: maxLength 200 y contador N/200; descripción 2000 en «Más opciones»', async () => {
    renderDialog([principal])
    const user = userEvent.setup()
    const name = await screen.findByLabelText('Nombre')
    expect(name).toHaveAttribute('maxLength', '200')
    await user.click(name)
    await user.paste('a'.repeat(250))
    expect((name as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Más opciones/ }))
    expect(screen.getByLabelText('Descripción')).toHaveAttribute('maxLength', '2000')
  })

  it('un 400 con errors[{field:"discountPercent"}] acaba bajo el descuento y no en el banner', async () => {
    vi.mocked(api.createWorkOrderLaborRequest).mockRejectedValueOnce(
      badRequest([{ field: 'discountPercent', message: 'Descuento no válido' }]),
    )
    renderDialog([principal])
    const user = userEvent.setup()
    fireEvent.change(screen.getByPlaceholderText('min'), { target: { value: '30' } })
    await user.click(screen.getByRole('button', { name: 'Crear M.O.' }))
    expect(await screen.findByText('Descuento no válido')).toBeInTheDocument()
    expect(screen.getByLabelText('Descuento %')).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 400 con tags.0 (lista del DTO) acaba en el campo de tags (fieldMap tags→tagsText)', async () => {
    vi.mocked(api.createWorkOrderLaborRequest).mockRejectedValueOnce(
      badRequest([{ field: 'tags.0', message: 'Etiqueta demasiado larga' }]),
    )
    renderDialog([principal])
    const user = userEvent.setup()
    fireEvent.change(screen.getByPlaceholderText('min'), { target: { value: '30' } })
    await user.click(screen.getByRole('button', { name: /Más opciones/ }))
    await user.click(screen.getByRole('button', { name: 'Crear M.O.' }))
    expect(await screen.findByText('Etiqueta demasiado larga')).toBeInTheDocument()
    expect(screen.getByLabelText('Tags (separadas por coma)')).toHaveAttribute('aria-invalid', 'true')
  })

  it('«Descartar cambios» sale de isDirty: sin editar cierra directo; tras editar pregunta', async () => {
    const { onOpenChange } = renderDialog([principal], labor)
    const user = userEvent.setup()
    await screen.findByDisplayValue('Mano de obra')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    onOpenChange.mockClear()
    await user.type(screen.getByLabelText('Nombre'), 'x')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})
