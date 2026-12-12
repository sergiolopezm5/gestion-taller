// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BaysManager } from '@/features/planning/components/bays-manager'
import { badRequest, renderApp } from '@/test/render-app'

const createBay = vi.fn()
vi.mock('@/features/planning/hooks/use-planning', () => ({
  useBays: () => ({ data: [], isLoading: false }),
  useCreateBay: () => ({ mutateAsync: (...args: unknown[]) => createBay(...args), isPending: false }),
  useUpdateBay: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

function setup() {
  const user = userEvent.setup()
  renderApp(<BaysManager />)
  return {
    user,
    name: screen.getByLabelText('Nombre del elevador o puesto') as HTMLInputElement,
    submit: () => user.click(screen.getByRole('button', { name: /Añadir/ })),
  }
}

beforeEach(() => {
  createBay.mockReset()
})

describe('BaysManager (T-0061)', () => {
  it('nombre vacío: error al salir, foco al enviar y no se crea', async () => {
    const { user, name, submit } = setup()
    await user.click(name)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    await submit()
    await waitFor(() => expect(name).toHaveFocus())
    expect(createBay).not.toHaveBeenCalled()
  })

  it('el nombre no pasa de 60 caracteres y muestra el contador', async () => {
    const { user, name } = setup()
    expect(name).toHaveAttribute('maxLength', '60')
    await user.click(name)
    await user.paste('e'.repeat(80))
    expect(name.value).toHaveLength(60)
    expect(screen.getByText('60/60')).toBeInTheDocument()
  })

  it('crear bien: envía nombre recortado y tipo, y deja el nombre vacío', async () => {
    createBay.mockResolvedValue({})
    const { user, name, submit } = setup()
    await user.type(name, '  Elevador 1 ')
    await submit()
    await waitFor(() => expect(createBay).toHaveBeenCalled())
    expect(createBay.mock.calls[0][0]).toEqual({ name: 'Elevador 1', type: 'LIFT' })
    await waitFor(() => expect(name.value).toBe(''))
  })

  it('un 400 con errors[{field:"name"}] acaba bajo el nombre, sin banner', async () => {
    createBay.mockImplementation(async () => {
      throw badRequest([{ field: 'name', message: 'Ya existe un elevador con ese nombre' }])
    })
    const { user, name, submit } = setup()
    await user.type(name, 'Elevador 1')
    await submit()
    expect(await screen.findByText('Ya existe un elevador con ese nombre')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(name).toHaveFocus())
  })

  it('un campo desconocido del servidor va al banner', async () => {
    createBay.mockImplementation(async () => {
      throw badRequest([{ field: 'tenantId', message: 'No permitido' }])
    })
    const { user, name, submit } = setup()
    await user.type(name, 'Elevador 1')
    await submit()
    expect(await screen.findByText('No permitido')).toBeInTheDocument()
    expect(name).not.toHaveAttribute('aria-invalid', 'true')
  })
})
