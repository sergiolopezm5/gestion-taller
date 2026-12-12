// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApplyServiceTemplateDialog } from '@/features/serviceTemplates/components/apply-service-template-dialog'
import { ApiError } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const applyServiceTemplateRequest = vi.fn()
vi.mock('@/features/workOrderServices/api/work-order-services-api', () => ({
  applyServiceTemplateRequest: (...args: unknown[]) => applyServiceTemplateRequest(...args),
}))
vi.mock('@/features/serviceTemplates/api/service-templates-api', () => ({
  getServiceTemplatesRequest: vi.fn(async () => [
    { id: 't1', name: 'Cambio de aceite', description: 'Con filtro', labors: [], parts: [] },
    { id: 't2', name: 'Frenos delanteros', description: null, labors: [], parts: [] },
  ]),
}))

function setup() {
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  queryClient.clear()
  render(
    <QueryClientProvider client={queryClient}>
      <AppAlertProvider>
        <ApplyServiceTemplateDialog open onOpenChange={onOpenChange} workOrderId="wo1" />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { user, onOpenChange }
}

beforeEach(() => {
  applyServiceTemplateRequest.mockReset()
})

describe('ApplyServiceTemplateDialog', () => {
  it('aplica la plantilla elegida con su id y cierra', async () => {
    applyServiceTemplateRequest.mockResolvedValue({})
    const { user, onOpenChange } = setup()
    const buttons = await screen.findAllByRole('button', { name: 'Añadir a la OT' })
    await user.click(buttons[1])
    await waitFor(() => expect(applyServiceTemplateRequest).toHaveBeenCalledWith('wo1', { templateId: 't2' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('un error del servidor sale una sola vez y el diálogo sigue abierto (el botón «Añadir» no envía el formulario)', async () => {
    applyServiceTemplateRequest.mockRejectedValue(new ApiError('Fallo del servidor', 500))
    const { user, onOpenChange } = setup()
    const buttons = await screen.findAllByRole('button', { name: 'Añadir a la OT' })
    await user.click(buttons[0])
    await screen.findByText('Fallo del servidor')
    expect(screen.getAllByText('Fallo del servidor')).toHaveLength(1)
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(screen.getAllByRole('button', { name: 'Añadir a la OT' })[0]).toBeEnabled()
  })

  it('la búsqueda filtra por nombre o descripción y no es un campo del formulario', async () => {
    const { user } = setup()
    await screen.findAllByRole('button', { name: 'Añadir a la OT' })
    await user.type(screen.getByLabelText('Buscar servicios predeterminados'), 'frenos')
    expect(screen.getAllByRole('button', { name: 'Añadir a la OT' })).toHaveLength(1)
    expect(screen.getByText('Frenos delanteros')).toBeInTheDocument()
  })

  it('«Listo» cierra sin aplicar nada', async () => {
    const { user, onOpenChange } = setup()
    await screen.findAllByRole('button', { name: 'Añadir a la OT' })
    await user.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(applyServiceTemplateRequest).not.toHaveBeenCalled()
  })
})
