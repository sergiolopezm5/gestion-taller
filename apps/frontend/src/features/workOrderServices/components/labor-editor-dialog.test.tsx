// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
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

