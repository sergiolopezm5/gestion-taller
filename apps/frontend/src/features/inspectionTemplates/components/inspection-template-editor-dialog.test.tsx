// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InspectionTemplateEditorDialog } from '@/features/inspectionTemplates/components/inspection-template-editor-dialog'
import type { InspectionTemplate } from '@/features/inspectionTemplates/model/types'
import { ApiError } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const api = vi.hoisted(() => ({
  createInspectionTemplateRequest: vi.fn(),
  updateInspectionTemplateRequest: vi.fn(),
  getInspectionTemplateByIdRequest: vi.fn(),
  updateInspectionTemplateSectionRequest: vi.fn(),
  updateInspectionTemplateItemRequest: vi.fn(),
  createInspectionTemplateSectionRequest: vi.fn(),
  createInspectionTemplateItemRequest: vi.fn(),
  deleteInspectionTemplateItemRequest: vi.fn(),
  deleteInspectionTemplateSectionRequest: vi.fn(),
  reorderInspectionTemplateItemsRequest: vi.fn(),
  reorderInspectionTemplateSectionsRequest: vi.fn(),
}))
vi.mock('@/features/inspectionTemplates/api/inspection-templates-api', () => api)

const stamp = { tenantId: 't', createdAt: '', updatedAt: '' }
const existing: InspectionTemplate = {
  id: 'tpl1',
  name: 'Revisión ITV',
  description: null,
  isArchived: false,
  archivedAt: null,
  ...stamp,
  sections: [
    {
      id: 'sec1',
      templateId: 'tpl1',
      title: 'Luces',
      description: null,
      position: 0,
      ...stamp,
      items: [{ id: 'it1', sectionId: 'sec1', title: 'Faros', description: null, position: 0, ...stamp }],
    },
  ],
}

function setup(template: InspectionTemplate | null) {
  const onOpenChange = vi.fn()
  const user = userEvent.setup()
  queryClient.clear()
  api.getInspectionTemplateByIdRequest.mockResolvedValue(template)
  render(
    <QueryClientProvider client={queryClient}>
      <AppAlertProvider>
        <InspectionTemplateEditorDialog open onOpenChange={onOpenChange} template={template} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { user, onOpenChange }
}

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset()
})

describe('InspectionTemplateEditorDialog · plantilla nueva', () => {
  it('nombre vacío: error en su campo, foco y sin petición; la estructura queda bloqueada', async () => {
    const { user } = setup(null)
    const name = screen.getByLabelText(/^Nombre/)
    await user.click(screen.getByRole('button', { name: 'Crear plantilla' }))
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    await waitFor(() => expect(name).toHaveFocus())
    expect(api.createInspectionTemplateRequest).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Añadir sección' })).toBeDisabled()
  })

  it('contador del nombre en el límite (200)', async () => {
    const { user } = setup(null)
    const name = screen.getByLabelText(/^Nombre/)
    expect(name).toHaveAttribute('maxlength', '200')
    await user.click(name)
    await user.paste('n'.repeat(230))
    expect((name as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
  })

  it('al crear manda el nombre recortado y desbloquea «Añadir sección»', async () => {
    api.createInspectionTemplateRequest.mockResolvedValue({ ...existing, sections: [] })
    const { user } = setup(null)
    await user.type(screen.getByLabelText(/^Nombre/), '  Revisión ITV  ')
    await user.click(screen.getByRole('button', { name: 'Crear plantilla' }))
    await waitFor(() => expect(api.createInspectionTemplateRequest).toHaveBeenCalledWith({ name: 'Revisión ITV', description: null }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Añadir sección' })).toBeEnabled())
  })

  it('400 con errors[] sobre name: bajo el nombre', async () => {
    api.createInspectionTemplateRequest.mockRejectedValue(
      new ApiError('Duplicada', 400, { statusCode: 400, errors: [{ field: 'name', message: 'Ya existe una plantilla con ese nombre' }] }),
    )
    const { user } = setup(null)
    await user.type(screen.getByLabelText(/^Nombre/), 'ITV')
    await user.click(screen.getByRole('button', { name: 'Crear plantilla' }))
    expect(await screen.findByText('Ya existe una plantilla con ese nombre')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nombre/)).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('InspectionTemplateEditorDialog · secciones y puntos (D-383)', () => {
  it('escribir en un punto no hace petición por tecla; solo al salir con cambio', async () => {
    api.updateInspectionTemplateItemRequest.mockResolvedValue({ ...existing.sections![0].items![0], title: 'Faros largos' })
    const { user } = setup(existing)
    const item = await screen.findByLabelText('Título de la punto')
    await user.type(item, ' largos')
    expect(api.updateInspectionTemplateItemRequest).not.toHaveBeenCalled()
    await user.tab()
    await waitFor(() => expect(api.updateInspectionTemplateItemRequest).toHaveBeenCalledTimes(1))
    expect(api.updateInspectionTemplateItemRequest).toHaveBeenCalledWith('it1', { title: 'Faros largos' })
  })

  it('título de sección vacío: error «Obligatorio» y sin petición', async () => {
    const { user } = setup(existing)
    const section = await screen.findByLabelText('Título de la sección')
    await user.clear(section)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    expect(api.updateInspectionTemplateSectionRequest).not.toHaveBeenCalled()
  })

  it('error del servidor al renombrar un punto sin campo (500): aviso del diálogo, una vez', async () => {
    api.updateInspectionTemplateItemRequest.mockRejectedValue(new ApiError('Fallo del servidor', 500))
    const { user } = setup(existing)
    await user.type(await screen.findByLabelText('Título de la punto'), 'x')
    await user.tab()
    await screen.findByText('Fallo del servidor')
    expect(screen.getAllByText('Fallo del servidor')).toHaveLength(1)
  })

  it('«Descartar cambios» solo por filas sucias: sin cambios cierra directo; con texto sin guardar pregunta', async () => {
    const { user, onOpenChange } = setup(existing)
    const item = await screen.findByLabelText('Título de la punto')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(screen.queryByText('¿Descartar cambios?')).toBeNull()

    onOpenChange.mockClear()
    await user.type(item, 'zz')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('¿Descartar cambios?')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('una fila ya guardada no cuenta como cambio al cerrar', async () => {
    api.updateInspectionTemplateItemRequest.mockResolvedValue({ ...existing.sections![0].items![0], title: 'Faros largos' })
    const { user, onOpenChange } = setup(existing)
    const item = await screen.findByLabelText('Título de la punto')
    await user.type(item, ' largos')
    await user.tab()
    await waitFor(() => expect(api.updateInspectionTemplateItemRequest).toHaveBeenCalled())
    await waitFor(() => expect(item).toHaveValue('Faros largos'))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(screen.queryByText('¿Descartar cambios?')).toBeNull()
  })
})
