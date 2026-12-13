// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InventoryCatalogSection } from '@/features/inventory/components/inventory-catalog-section'
import { InventoryItemDetailPage } from '@/features/inventory/pages/inventory-item-detail-page'
import { ApiError } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const adjustInventoryRequest = vi.fn()
const item = {
  materialId: 'm1',
  quantity: '10',
  onHand: '10',
  effectiveMinStock: 2,
  material: { id: 'm1', name: 'Filtro de aceite', sku: 'FIL-1', unit: 'ud', brand: 'Bosch', type: 'STANDARD', isActive: true },
}
vi.mock('@/features/inventory/api/inventory-api', () => ({
  adjustInventoryRequest: (...args: unknown[]) => adjustInventoryRequest(...args),
  getInventoryRequest: vi.fn(async () => [item]),
  getInventoryCategoriesRequest: vi.fn(async () => []),
  getInventorySubcategoriesRequest: vi.fn(async () => []),
  getSupplierProductsRequest: vi.fn(async () => []),
  getInventoryPriceHistoryRequest: vi.fn(async () => []),
}))
vi.mock('@/features/suppliers/api/suppliers-api', () => ({ getSuppliersRequest: vi.fn(async () => []) }))
vi.mock('@/features/auth/model/auth-store', () => ({
  useAuth: () => ({ user: { role: 'ADMIN', userId: 'u1' } }),
}))
vi.mock('@/shared/ui/app-shell/mobile-detail-topbar', () => ({ useMobileDetailTopbar: () => undefined }))

function renderScreen(screenName: 'detail' | 'catalog') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <MemoryRouter initialEntries={['/inventory/m1']}>
          <Routes>
            <Route
              path="/inventory/:materialId"
              element={screenName === 'detail' ? <InventoryItemDetailPage /> : <InventoryCatalogSection mode="materials" canWrite />}
            />
          </Routes>
        </MemoryRouter>
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { user, invalidate }
}

async function openAdjust(screenName: 'detail' | 'catalog', user: ReturnType<typeof userEvent.setup>) {
  if (screenName === 'detail') {
    await user.click(await screen.findByRole('button', { name: 'Ajustar stock' }))
  } else {
    await screen.findByText('Filtro de aceite')
    const [actions] = screen.getAllByRole('button', { name: 'Acciones' })
    await user.click(actions)
    await user.click(await screen.findByRole('menuitem', { name: 'Ajustar stock' }))
  }
  return screen.findByRole('dialog')
}

beforeEach(() => {
  adjustInventoryRequest.mockReset()
})

describe.each(['detail', 'catalog'] as const)('Ajuste de stock desde la pantalla «%s» (D-384)', (screenName) => {
  it('mismo total: «Sin cambios» en el campo del total y sin petición', async () => {
    const { user } = renderScreen(screenName)
    const dialog = await openAdjust(screenName, user)
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar ajuste' }))
    expect(await within(dialog).findByText(/Sin cambios/)).toBeInTheDocument()
    expect(adjustInventoryRequest).not.toHaveBeenCalled()
  })

  it('total nuevo: manda delta = total − actual, invalida inventario y stock bajo y cierra', async () => {
    adjustInventoryRequest.mockResolvedValue({})
    const { user, invalidate } = renderScreen(screenName)
    const dialog = await openAdjust(screenName, user)
    const total = within(dialog).getByLabelText(/Nuevo total/)
    await user.clear(total)
    await user.type(total, '7.5')
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar ajuste' }))
    await waitFor(() => expect(adjustInventoryRequest).toHaveBeenCalledWith('m1', { delta: -2.5, note: undefined }))
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown }).queryKey)
    expect(keys).toContainEqual(queryKeys.inventory)
    expect(keys).toContainEqual(queryKeys.inventoryLowStock)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('un 500 sale en el aviso del modal, una vez, y el modal sigue abierto', async () => {
    adjustInventoryRequest.mockRejectedValue(new ApiError('Fallo del servidor', 500))
    const { user } = renderScreen(screenName)
    const dialog = await openAdjust(screenName, user)
    const total = within(dialog).getByLabelText(/Nuevo total/)
    await user.clear(total)
    await user.type(total, '3')
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar ajuste' }))
    await within(dialog).findByText('Fallo del servidor')
    expect(screen.getAllByText('Fallo del servidor')).toHaveLength(1)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
