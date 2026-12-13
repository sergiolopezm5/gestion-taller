import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import {
  getInventoryCategoriesRequest,
  getInventoryCategorySettingsRequest,
  getInventorySettingsRequest,
  getInventorySubcategoriesRequest,
  getInventorySubcategorySettingsRequest,
  updateInventoryCategorySettingsRequest,
  updateInventorySettingsRequest,
  updateInventorySubcategorySettingsRequest,
} from '@/features/inventory/api/inventory-api'
import {
  normalizeInventoryScopeSettingsForm,
  normalizeInventorySettingsForm,
  sortSubcategories,
} from '@/features/inventory/lib/ui'
import { queryKeys } from '@/shared/api/query-keys'
import { InventoryScopeSettingsCard } from '@/features/inventory/components/inventory-scope-settings-card'
import { getErrorMessage } from '@/shared/api/http-client'

export function InventorySettingsForm({ canWrite }: { canWrite: boolean }) {
  const queryClient = useQueryClient()
  const [tenantForm, setTenantForm] = useState({
    defaultTaxPercent: '',
    defaultMarginPercent: '',
    defaultDiscountPercent: '',
    defaultMinStock: '',
  })
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState('')
  const [categoryForm, setCategoryForm] = useState({
    taxPercent: '',
    marginPercent: '',
    discountPercent: '',
    minStock: '',
  })
  const [subcategoryForm, setSubcategoryForm] = useState({
    taxPercent: '',
    marginPercent: '',
    discountPercent: '',
    minStock: '',
  })

  const settingsQuery = useQuery({
    queryKey: queryKeys.inventorySettings,
    queryFn: getInventorySettingsRequest,
  })
  const categoriesQuery = useQuery({
    queryKey: queryKeys.inventoryCategories,
    queryFn: getInventoryCategoriesRequest,
  })
  const subcategoriesQuery = useQuery({
    queryKey: queryKeys.inventorySubcategories(),
    queryFn: () => getInventorySubcategoriesRequest(),
  })
  const categorySettingsQuery = useQuery({
    queryKey: selectedCategoryId ? ['inventory-category-settings', selectedCategoryId] : ['inventory-category-settings-disabled'],
    queryFn: () => getInventoryCategorySettingsRequest(selectedCategoryId),
    enabled: Boolean(selectedCategoryId),
  })
  const subcategorySettingsQuery = useQuery({
    queryKey: selectedSubcategoryId ? ['inventory-subcategory-settings', selectedSubcategoryId] : ['inventory-subcategory-settings-disabled'],
    queryFn: () => getInventorySubcategorySettingsRequest(selectedSubcategoryId),
    enabled: Boolean(selectedSubcategoryId),
  })

  useEffect(() => {
    // Server settings are the source of truth after each scope change/refetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTenantForm(normalizeInventorySettingsForm(settingsQuery.data))
  }, [settingsQuery.data])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCategoryForm(normalizeInventoryScopeSettingsForm(categorySettingsQuery.data))
  }, [categorySettingsQuery.data])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSubcategoryForm(normalizeInventoryScopeSettingsForm(subcategorySettingsQuery.data))
  }, [subcategorySettingsQuery.data])

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.inventorySettings }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inventoryLowStock }),
    ])
    if (selectedCategoryId) {
      await queryClient.invalidateQueries({ queryKey: ['inventory-category-settings', selectedCategoryId] })
    }
    if (selectedSubcategoryId) {
      await queryClient.invalidateQueries({ queryKey: ['inventory-subcategory-settings', selectedSubcategoryId] })
    }
  }

  const tenantMutation = useMutation({
    mutationFn: () => updateInventorySettingsRequest(tenantForm),
    onSuccess: invalidate,
  })
  const categoryMutation = useMutation({
    mutationFn: () => updateInventoryCategorySettingsRequest(selectedCategoryId, categoryForm),
    onSuccess: invalidate,
  })
  const subcategoryMutation = useMutation({
    mutationFn: () => updateInventorySubcategorySettingsRequest(selectedSubcategoryId, subcategoryForm),
    onSuccess: invalidate,
  })

  const categories = categoriesQuery.data ?? []
  const subcategories = subcategoriesQuery.data ?? []
  const filteredSubcategories = selectedCategoryId
    ? sortSubcategories(subcategories, selectedCategoryId)
    : subcategories

  return (
    <div className="space-y-3">
      <InventoryScopeSettingsCard
        title="Defaults del taller"
        description="Si una categoria, subcategoria o producto no define override, se usan estos valores."
        value={{
          taxPercent: tenantForm.defaultTaxPercent,
          marginPercent: tenantForm.defaultMarginPercent,
          discountPercent: tenantForm.defaultDiscountPercent,
          minStock: tenantForm.defaultMinStock,
        }}
        disabled={!canWrite}
        onChange={(patch) =>
          setTenantForm((prev) => ({
            defaultTaxPercent: patch.taxPercent ?? prev.defaultTaxPercent,
            defaultMarginPercent: patch.marginPercent ?? prev.defaultMarginPercent,
            defaultDiscountPercent: patch.discountPercent ?? prev.defaultDiscountPercent,
            defaultMinStock: patch.minStock ?? prev.defaultMinStock,
          }))
        }
      />

      {canWrite ? (
        <Button onClick={() => tenantMutation.mutate()} disabled={tenantMutation.isPending}>
          {tenantMutation.isPending ? 'Guardando defaults...' : 'Guardar defaults'}
        </Button>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-[13px] font-medium">Categoria</label>
            <Select
              value={selectedCategoryId}
              onChange={(event) => {
                setSelectedCategoryId(event.target.value)
                setSelectedSubcategoryId('')
              }}
            >
              <option value="">Seleccionar</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </div>

          <InventoryScopeSettingsCard
            title="Override de categoria"
            description="Deja campos vacios para heredar del taller."
            value={categoryForm}
            disabled={!canWrite || !selectedCategoryId}
            onChange={(patch) => setCategoryForm((prev) => ({ ...prev, ...patch }))}
          />
          {canWrite ? (
            <Button
              variant="outline"
              onClick={() => categoryMutation.mutate()}
              disabled={!selectedCategoryId || categoryMutation.isPending}
            >
              Guardar categoria
            </Button>
          ) : null}
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-[13px] font-medium">Subcategoria</label>
            <Select
              value={selectedSubcategoryId}
              onChange={(event) => setSelectedSubcategoryId(event.target.value)}
            >
              <option value="">Seleccionar</option>
              {filteredSubcategories.map((subcategory) => (
                <option key={subcategory.id} value={subcategory.id}>
                  {subcategory.name}
                </option>
              ))}
            </Select>
          </div>

          <InventoryScopeSettingsCard
            title="Override de subcategoria"
            description="Deja campos vacios para heredar de categoria o taller."
            value={subcategoryForm}
            disabled={!canWrite || !selectedSubcategoryId}
            onChange={(patch) => setSubcategoryForm((prev) => ({ ...prev, ...patch }))}
          />
          {canWrite ? (
            <Button
              variant="outline"
              onClick={() => subcategoryMutation.mutate()}
              disabled={!selectedSubcategoryId || subcategoryMutation.isPending}
            >
              Guardar subcategoria
            </Button>
          ) : null}
        </div>
      </div>

      {tenantMutation.error ? <p className="text-sm text-destructive">{getErrorMessage(tenantMutation.error)}</p> : null}
      {categoryMutation.error ? <p className="text-sm text-destructive">{getErrorMessage(categoryMutation.error)}</p> : null}
      {subcategoryMutation.error ? <p className="text-sm text-destructive">{getErrorMessage(subcategoryMutation.error)}</p> : null}
    </div>
  )
}
