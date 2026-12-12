// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SaveServiceAsTemplateDialog } from '@/features/serviceTemplates/components/save-service-as-template-dialog'
import type { WorkOrderService } from '@/features/workOrderServices/model/types'
import { ApiError } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const saveServiceAsTemplateRequest = vi.fn()
vi.mock('@/features/workOrderServices/api/work-order-services-api', () => ({
  saveServiceAsTemplateRequest: (...args: unknown[]) => saveServiceAsTemplateRequest(...args),
}))

const service = { id: 's1', name: 'Cambio de aceite', description: 'Con filtro' } as unknown as WorkOrderService

function setup() {
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={queryClient}>
      <AppAlertProvider>
        <SaveServiceAsTemplateDialog open onOpenChange={onOpenChange} workOrderId="wo1" service={service} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return {
    user,
    onOpenChange,
    name: screen.getByLabelText(/^Nombre/),
    description: screen.getByLabelText('Descripción'),
    submit: () => user.click(screen.getByRole('button', { name: 'Guardar plantilla' })),
  }
}

beforeEach(() => {
  saveServiceAsTemplateRequest.mockReset()
})

describe('SaveServiceAsTemplateDialog', () => {
  it('arranca con el nombre y la descripción del servicio', () => {
    const { name, description } = setup()
    expect(name).toHaveValue('Cambio de aceite')
    expect(description).toHaveValue('Con filtro')
  })

  it('nombre vacío: error al salir, foco al enviar y sin petición', async () => {
    const { user, name, submit } = setup()
    await user.clear(name)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    await submit()
    await waitFor(() => expect(name).toHaveFocus())
    expect(saveServiceAsTemplateRequest).not.toHaveBeenCalled()
  })

  it('contador y maxLength: nombre 200, descripción 2000', async () => {
    const { user, name, description } = setup()
    expect(name).toHaveAttribute('maxlength', '200')
    expect(description).toHaveAttribute('maxlength', '2000')
    await user.clear(name)
    await user.click(name)
    await user.paste('n'.repeat(260))
    expect((name as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
  })

  it('guarda con el nombre recortado, la descripción vacía como null y cierra', async () => {
    saveServiceAsTemplateRequest.mockResolvedValue({})
    const { user, name, description, submit, onOpenChange } = setup()
    await user.clear(name)
    await user.type(name, '  Plantilla aceite  ')
    await user.clear(description)
    await submit()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(saveServiceAsTemplateRequest).toHaveBeenCalledWith('wo1', 's1', { name: 'Plantilla aceite', description: null })
  })

  it('400 con errors[] sobre name: bajo el nombre y el diálogo sigue abierto', async () => {
    saveServiceAsTemplateRequest.mockRejectedValue(
      new ApiError('Duplicada', 400, { statusCode: 400, errors: [{ field: 'name', message: 'Ya existe una plantilla con ese nombre' }] }),
    )
    const { name, submit, onOpenChange } = setup()
    await submit()
    expect(await screen.findByText('Ya existe una plantilla con ese nombre')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })

  it('un 500 sale una sola vez en el aviso del diálogo', async () => {
    saveServiceAsTemplateRequest.mockRejectedValue(new ApiError('Fallo del servidor', 500))
    const { submit } = setup()
    await submit()
    await screen.findByText('Fallo del servidor')
    expect(screen.getAllByText('Fallo del servidor')).toHaveLength(1)
  })
})
