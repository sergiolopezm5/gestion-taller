// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ShelvesManager } from '@/features/shelves/components/shelves-manager'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const createShelf = vi.fn()
const updateShelf = vi.fn()
vi.mock('@/features/shelves/hooks/use-shelves', () => ({
  useShelves: () => ({ data: [{ id: 'sh1', code: 'E-01', isActive: true, assignments: [] }], isLoading: false, error: null }),
  useCreateShelf: () => ({ mutateAsync: (...args: unknown[]) => createShelf(...args), isPending: false }),
  useUpdateShelf: () => ({ mutateAsync: (...args: unknown[]) => updateShelf(...args), isPending: false }),
}))

function setup() {
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <ShelvesManager />
    </AppAlertProvider>,
  )
  return {
    user,
    input: screen.getByLabelText('Código de la nueva estantería'),
    submit: () => user.click(screen.getByRole('button', { name: /Añadir/ })),
  }
}

beforeEach(() => {
  createShelf.mockReset()
  updateShelf.mockReset()
})

describe('ShelvesManager · alta de estantería', () => {
  it('código vacío: error al salir, foco al enviar y sin petición', async () => {
    const { user, input, submit } = setup()
    await user.click(input)
    await user.tab()
    expect(await screen.findByText('Obligatorio')).toBeInTheDocument()
    await submit()
    await waitFor(() => expect(input).toHaveFocus())
    expect(createShelf).not.toHaveBeenCalled()
  })

  it('contador en el límite del DTO (40) y no deja escribir más', async () => {
    const { user, input } = setup()
    expect(input).toHaveAttribute('maxlength', '40')
    await user.click(input)
    await user.paste('E'.repeat(60))
    expect((input as HTMLInputElement).value).toHaveLength(40)
    expect(screen.getByText('40/40')).toBeInTheDocument()
  })

  it('crea con el código recortado y limpia el campo', async () => {
    createShelf.mockResolvedValue({})
    const { user, input, submit } = setup()
    await user.type(input, '  A3  ')
    await submit()
    await waitFor(() => expect(createShelf).toHaveBeenCalledWith('A3'))
    await waitFor(() => expect(input).toHaveValue(''))
  })

  it('400 con errors[] sobre code: bajo el campo', async () => {
    createShelf.mockRejectedValue(
      new ApiError('Duplicado', 400, { statusCode: 400, errors: [{ field: 'code', message: 'Ya existe esa estantería' }] }),
    )
    const { user, input, submit } = setup()
    await user.type(input, 'E-01')
    await submit()
    expect(await screen.findByText('Ya existe esa estantería')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })

  it('un 500 sale como aviso, no en el campo', async () => {
    createShelf.mockRejectedValue(new ApiError('Fallo del servidor', 500))
    const { user, input, submit } = setup()
    await user.type(input, 'E-02')
    await submit()
    expect(await screen.findByText('Fallo del servidor')).toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid', 'true')
  })
})
