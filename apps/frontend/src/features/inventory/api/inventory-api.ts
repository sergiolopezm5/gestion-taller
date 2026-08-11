import { httpRequest } from '@/shared/api/http-client'
import type {
  AdjustInventoryDto,
  InventoryCategory,
  InventoryItem,
  InventoryMovement,
  PendingNormalizationMaterial,
  InventoryScopeSettings,
  InventorySearchItem,
  InventorySubcategory,
  SuggestedSalePrice,
  SupplierProduct,
  TenantInventorySettings,
} from '@/features/inventory/model/types'

export function getInventoryRequest() {
  return httpRequest<InventoryItem[]>('/inventory')
}

export function adjustInventoryRequest(materialId: string, payload: AdjustInventoryDto) {
  return httpRequest<InventoryItem>(`/inventory/${materialId}/adjust`, {
    method: 'POST',
    body: payload,
  })
}

export function getInventorySearchRequest(params: { q: string; limit?: number }) {
  const query = new URLSearchParams()
  if (params.q.trim()) query.set('q', params.q.trim())
  if (params.limit) query.set('limit', String(params.limit))
  const qs = query.toString()
  return httpRequest<InventorySearchItem[]>(`/inventory/search${qs ? `?${qs}` : ''}`)
}

export function getInventoryLowStockRequest() {
  return httpRequest<InventoryItem[]>('/inventory/low-stock')
}

export function getInventoryPendingNormalizationRequest() {
  return httpRequest<PendingNormalizationMaterial[]>('/inventory/pending-normalization')
}

export function getInventoryCategoriesRequest() {
  return httpRequest<InventoryCategory[]>('/inventory/categories')
}

export function createInventoryCategoryRequest(payload: Pick<InventoryCategory, 'name' | 'position'>) {
  return httpRequest<InventoryCategory>('/inventory/categories', {
    method: 'POST',
    body: payload,
  })
}

export function updateInventoryCategoryRequest(
  id: string,
  payload: Partial<Pick<InventoryCategory, 'name' | 'position'>>,
) {
  return httpRequest<InventoryCategory>(`/inventory/categories/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteInventoryCategoryRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/inventory/categories/${id}`, {
    method: 'DELETE',
  })
}

export function getInventorySubcategoriesRequest(categoryId?: string) {
  const query = new URLSearchParams()
  if (categoryId) {
    query.set('categoryId', categoryId)
  }
  const suffix = query.size ? `?${query.toString()}` : ''
  return httpRequest<InventorySubcategory[]>(`/inventory/subcategories${suffix}`)
}

export function createInventorySubcategoryRequest(
  payload: Pick<InventorySubcategory, 'categoryId' | 'name' | 'position'>,
) {
  return httpRequest<InventorySubcategory>('/inventory/subcategories', {
    method: 'POST',
    body: payload,
  })
}

export function updateInventorySubcategoryRequest(
  id: string,
  payload: Partial<Pick<InventorySubcategory, 'categoryId' | 'name' | 'position'>>,
) {
  return httpRequest<InventorySubcategory>(`/inventory/subcategories/${id}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteInventorySubcategoryRequest(id: string) {
  return httpRequest<{ success: boolean }>(`/inventory/subcategories/${id}`, {
    method: 'DELETE',
  })
}

export function getInventorySettingsRequest() {
  return httpRequest<TenantInventorySettings>('/inventory/settings')
}

export function updateInventorySettingsRequest(payload: Partial<TenantInventorySettings>) {
  return httpRequest<TenantInventorySettings>('/inventory/settings', {
    method: 'PUT',
    body: payload,
  })
}

export function getInventoryCategorySettingsRequest(categoryId: string) {
  return httpRequest<InventoryScopeSettings>(`/inventory/categories/${categoryId}/settings`)
}

export function updateInventoryCategorySettingsRequest(
  categoryId: string,
  payload: Partial<InventoryScopeSettings>,
) {
  return httpRequest<InventoryScopeSettings>(`/inventory/categories/${categoryId}/settings`, {
    method: 'PUT',
    body: payload,
  })
}

export function getInventorySubcategorySettingsRequest(subcategoryId: string) {
  return httpRequest<InventoryScopeSettings>(`/inventory/subcategories/${subcategoryId}/settings`)
}

export function updateInventorySubcategorySettingsRequest(
  subcategoryId: string,
  payload: Partial<InventoryScopeSettings>,
) {
  return httpRequest<InventoryScopeSettings>(`/inventory/subcategories/${subcategoryId}/settings`, {
    method: 'PUT',
    body: payload,
  })
}

export function createOpeningBalanceRequest(payload: {
  lines: Array<{ materialId: string; quantity: string | number; unitCost?: string | number | null }>
}) {
  return httpRequest<{ items: InventoryItem[] }>('/inventory/opening-balance', {
    method: 'POST',
    body: payload,
  })
}

export function getSuggestedSalePriceRequest(materialId: string, supplierId?: string) {
  const query = new URLSearchParams()
  if (supplierId) {
    query.set('supplierId', supplierId)
  }
  const suffix = query.size ? `?${query.toString()}` : ''
  return httpRequest<SuggestedSalePrice>(`/inventory/items/${materialId}/suggested-sale-price${suffix}`)
}

export function getSupplierProductsRequest(materialId: string) {
  return httpRequest<SupplierProduct[]>(`/inventory/items/${materialId}/suppliers`)
}

export function getInventoryMovementsRequest(materialId: string) {
  return httpRequest<InventoryMovement[]>(`/inventory/items/${materialId}/movements`)
}

export function createSupplierProductRequest(
  materialId: string,
  payload: Partial<SupplierProduct> & { supplierId: string },
) {
  return httpRequest<SupplierProduct>(`/inventory/items/${materialId}/suppliers`, {
    method: 'POST',
    body: payload,
  })
}

export function updateSupplierProductRequest(
  materialId: string,
  supplierProductId: string,
  payload: Partial<SupplierProduct>,
) {
  return httpRequest<SupplierProduct>(`/inventory/items/${materialId}/suppliers/${supplierProductId}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteSupplierProductRequest(materialId: string, supplierProductId: string) {
  return httpRequest<{ success: boolean }>(`/inventory/items/${materialId}/suppliers/${supplierProductId}`, {
    method: 'DELETE',
  })
}
