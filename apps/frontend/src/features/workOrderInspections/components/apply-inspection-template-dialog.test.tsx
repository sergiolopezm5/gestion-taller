// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApplyInspectionTemplateDialog } from '@/features/workOrderInspections/components/apply-inspection-template-dialog'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

vi.mock('@/features/inspectionTemplates/api/inspection-templates-api', () => ({
  getInspectionTemplatesRequest: vi.fn(async () => [
    { id: 't1', name: 'Revisión ITV', description: null, _count: { sections: 3 } },
    { id: 't2', name: 'Pre-vacaciones', description: 'Completa', _count: { sections: 5 } },
  ]),
}))
vi.mock('@/features/workOrderInspections/api/work-order-inspections-api', () => ({
  getWorkOrderInspectionsRequest: vi.fn(async () => [{ id: 'i1', templateId: 't1', linkedServices: [] }]),
}))

function setup(props: { errorMessage?: string; isSubmitting?: boolean } = {}) {
  const onOpenChange = vi.fn()
  const onApply = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <ApplyInspectionTemplateDialog open onOpenChange={onOpenChange} workOrderId="wo1" onApply={onApply} {...props} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { user, onOpenChange, onApply }
}

describe('ApplyInspectionTemplateDialog', () => {
  it('elegir una plantilla llama a onApply con su id; la ya añadida a la OT está desactivada', async () => {
    const { user, onApply } = setup()
    const added = await screen.findByRole('button', { name: /Revisión ITV/ })
    expect(added).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /Pre-vacaciones/ }))
    expect(onApply).toHaveBeenCalledWith('t2')
    expect(onApply).toHaveBeenCalledTimes(1)
  })

  it('el error que llega del padre se ve una sola vez', async () => {
    setup({ errorMessage: 'No se pudo aplicar la plantilla' })
    await screen.findByRole('button', { name: /Pre-vacaciones/ })
    expect(screen.getAllByText('No se pudo aplicar la plantilla')).toHaveLength(1)
  })

  it('«Listo» no envía nada: solo cierra', async () => {
    const { user, onOpenChange, onApply } = setup()
    await screen.findByRole('button', { name: /Pre-vacaciones/ })
    await user.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onApply).not.toHaveBeenCalled()
  })

  it('mientras se aplica, las plantillas quedan bloqueadas (sin doble envío)', async () => {
    setup({ isSubmitting: true })
    expect(await screen.findByRole('button', { name: /Pre-vacaciones/ })).toBeDisabled()
  })

  it('la búsqueda filtra y sin resultados lo dice', async () => {
    const { user } = setup()
    await screen.findByRole('button', { name: /Pre-vacaciones/ })
    await user.type(screen.getByLabelText('Buscar inspección'), 'zzz')
    expect(screen.getByText('Sin resultados para esa búsqueda.')).toBeInTheDocument()
  })
})
