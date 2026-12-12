// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CategoryManager } from '@/features/inventory/components/category-manager'
import { ApiError } from '@/shared/api/http-client'

const api = vi.hoisted(() => ({
  createInventoryCategoryRequest: vi.fn(),
  createInventorySubcategoryRequest: vi.fn(),
  deleteInventoryCategoryRequest: vi.fn(),
  deleteInventorySubcategoryRequest: vi.fn(),
  updateInventoryCategoryRequest: vi.fn(),
  updateInventorySubcategoryRequest: vi.fn(),
  getInventoryCategoriesRequest: vi.fn(async () => [{ id: 'c1', name: 'Filtros', position: 0 }]),
  getInventorySubcategoriesRequest: vi.fn(async () => [{ id: 's1', categoryId: 'c1', name: 'Aire', position: 0 }]),
}))
vi.mock('@/features/inventory/api/inventory-api', () => api)

function setup() {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <CategoryManager canWrite />
    </QueryClientProvider>,
  )
  return { user }
}

beforeEach(() => {
  api.createInventoryCategoryRequest.mockReset()
  api.createInventorySubcategoryRequest.mockReset()
  api.updateInventoryCategoryRequest.mockReset()
})

describe('CategoryManager', () => {
  it('el alta de subcategoría está bloqueada hasta elegir categoría y entonces cuelga de ella', async () => {
    api.createInventorySubcategoryRequest.mockResolvedValue({})
    const { user } = setup()
    await screen.findByText(/Filtros/)
    const input = screen.getByLabelText('Nombre de la nueva subcategoría')
    expect(input).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /Filtros/ }))
    // El formulario se remonta al cambiar de categoría (key): se vuelve a buscar el campo.
    const enabled = screen.getByLabelText('Nombre de la nueva subcategoría')
    expect(enabled).toBeEnabled()
    await user.type(enabled, 'Habitáculo')
    await user.click(screen.getAllByRole('button', { name: 'Agregar' })[1])
    await waitFor(() =>
      expect(api.createInventorySubcategoryRequest).toHaveBeenCalledWith({ categoryId: 'c1', name: 'Habitáculo', position: 1 }),
    )
  })

  it('alta de categoría con el nombre recortado y posición = nº de categorías', async () => {
    api.createInventoryCategoryRequest.mockResolvedValue({})
    const { user } = setup()
    await screen.findByText(/Filtros/)
    await user.type(screen.getByLabelText('Nombre de la nueva categoría'), ' Aceites ')
    await user.click(screen.getAllByRole('button', { name: 'Agregar' })[0])
    await waitFor(() => expect(api.createInventoryCategoryRequest).toHaveBeenCalledWith({ name: 'Aceites', position: 1 }))
  })

  it('renombrar con error del servidor: mensaje en español en el aviso, no la excepción en crudo', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('Nuevo')
    api.updateInventoryCategoryRequest.mockRejectedValue(new ApiError('Fallo del servidor', 500))
    const { user } = setup()
    await screen.findByText(/Filtros/)
    await user.click(screen.getAllByRole('button', { name: 'Renombrar' })[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo del servidor')
    expect(api.updateInventoryCategoryRequest).toHaveBeenCalledWith('c1', { name: 'Nuevo' })
  })

  it('renombrar cancelado o vacío no hace petición', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('   ')
    const { user } = setup()
    await screen.findByText(/Filtros/)
    await user.click(screen.getAllByRole('button', { name: 'Renombrar' })[0])
    expect(prompt).toHaveBeenCalled()
    expect(api.updateInventoryCategoryRequest).not.toHaveBeenCalled()
  })
})
