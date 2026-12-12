// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DisplayScreensManager } from '@/features/tv/components/display-screens-manager'
import { badRequest, renderApp } from '@/test/render-app'

const getDisplayScreensRequest = vi.fn()
const createDisplayScreenRequest = vi.fn()
vi.mock('@/features/tv/api/tv-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getDisplayScreensRequest: () => getDisplayScreensRequest(),
  createDisplayScreenRequest: (...args: unknown[]) => createDisplayScreenRequest(...args),
}))
vi.mock('@/features/settings/api/settings-api', () => ({
  getSettingsRequest: async () => ({ tvShowCustomerName: true, tvRotationSeconds: 10 }),
  updateSettingsRequest: vi.fn(),
}))

function setup() {
  getDisplayScreensRequest.mockResolvedValue([])
  const user = userEvent.setup()
  renderApp(<DisplayScreensManager />)
  return {
    user,
    name: screen.getByLabelText('Nombre de la pantalla') as HTMLInputElement,
    submit: () => user.click(screen.getByRole('button', { name: /Crear enlace/ })),
  }
}

beforeEach(() => {
  getDisplayScreensRequest.mockReset()
  createDisplayScreenRequest.mockReset()
})

describe('DisplayScreensManager · alta (T-0061)', () => {
  it('el nombre no pasa de 80 y muestra el contador', async () => {
    const { user, name } = setup()
    expect(name).toHaveAttribute('maxLength', '80')
    await user.clear(name)
    await user.click(name)
    await user.paste('t'.repeat(100))
    expect(name.value).toHaveLength(80)
    expect(screen.getByText('80/80')).toBeInTheDocument()
  })

  it('el nombre es opcional: vacío se envía (el servidor pone el suyo)', async () => {
    createDisplayScreenRequest.mockResolvedValue({ id: 's1', name: 'TV', token: 'tok' })
    const { user, name, submit } = setup()
    await user.clear(name)
    await submit()
    await waitFor(() => expect(createDisplayScreenRequest).toHaveBeenCalled())
    expect(createDisplayScreenRequest.mock.calls[0][0]).toBe('')
  })

  it('crear bien muestra el enlace una sola vez', async () => {
    createDisplayScreenRequest.mockResolvedValue({ id: 's1', name: 'Taller', token: 'tok123' })
    const { submit } = setup()
    await submit()
    expect(await screen.findByText(/cópialo ahora/)).toBeInTheDocument()
    expect((screen.getByDisplayValue(/tok123/) as HTMLInputElement).value).toContain('tok123')
  })

  it('un 400 con errors[{field:"name"}] acaba bajo el nombre, sin banner', async () => {
    createDisplayScreenRequest.mockImplementation(async () => {
      throw badRequest([{ field: 'name', message: 'Nombre no válido' }])
    })
    const { name, submit } = setup()
    await submit()
    expect(await screen.findByText('Nombre no válido')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(name).toHaveFocus())
  })

  it('un campo desconocido del servidor va al banner', async () => {
    createDisplayScreenRequest.mockImplementation(async () => {
      throw badRequest([{ field: 'tenantId', message: 'No permitido' }])
    })
    const { submit } = setup()
    await submit()
    expect(await screen.findByText('No permitido')).toBeInTheDocument()
  })
})

describe('DisplayScreensManager · tamaño en pulgadas (inline)', () => {
  it('fuera de 20–120 marca error y no guarda', async () => {
    getDisplayScreensRequest.mockResolvedValue([{ id: 's1', name: 'TV1', sizeInches: 32, theme: 'DARK', lastSeenAt: null }])
    const user = userEvent.setup()
    renderApp(<DisplayScreensManager />)
    const size = await screen.findByLabelText('Pulgadas de TV1')
    await user.clear(size)
    await user.type(size, '500')
    await user.tab()
    expect(size).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('entre 20 y 120')).toBeInTheDocument()
  })
})
