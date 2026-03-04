import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  createInventoryCategoryRequest,
  createInventorySubcategoryRequest,
  deleteInventoryCategoryRequest,
  deleteInventorySubcategoryRequest,
  getInventoryCategoriesRequest,
  getInventorySubcategoriesRequest,
  updateInventoryCategoryRequest,
  updateInventorySubcategoryRequest,
} from '@/features/inventory/api/inventory-api'
import { inventoryCategoryLabel } from '@/features/inventory/lib/ui'
import { queryKeys } from '@/shared/api/query-keys'

export function CategoryManager({ canWrite }: { canWrite: boolean }) {
  const queryClient = useQueryClient()
  const [categoryName, setCategoryName] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [subcategoryName, setSubcategoryName] = useState('')

  const categoriesQuery = useQuery({
    queryKey: queryKeys.inventoryCategories,
    queryFn: getInventoryCategoriesRequest,
  })
  const subcategoriesQuery = useQuery({
    queryKey: queryKeys.inventorySubcategories(),
    queryFn: () => getInventorySubcategoriesRequest(),
  })

  const categories = categoriesQuery.data ?? []
  const subcategories = subcategoriesQuery.data ?? []

  const scopedSubcategories = useMemo(
    () => subcategories.filter((item) => item.categoryId === selectedCategoryId),
    [selectedCategoryId, subcategories],
  )

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.inventoryCategories }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inventorySubcategories() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
    ])
  }

  const createCategoryMutation = useMutation({
    mutationFn: () => createInventoryCategoryRequest({ name: categoryName, position: categories.length }),
    onSuccess: async () => {
      setCategoryName('')
      await invalidate()
    },
  })

  const createSubcategoryMutation = useMutation({
    mutationFn: () =>
      createInventorySubcategoryRequest({
        categoryId: selectedCategoryId,
        name: subcategoryName,
        position: scopedSubcategories.length,
      }),
    onSuccess: async () => {
      setSubcategoryName('')
      await invalidate()
    },
  })

  const removeCategoryMutation = useMutation({
    mutationFn: deleteInventoryCategoryRequest,
    onSuccess: invalidate,
  })
  const removeSubcategoryMutation = useMutation({
    mutationFn: deleteInventorySubcategoryRequest,
    onSuccess: invalidate,
  })

  return (
    <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="space-y-4 rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Categorias</h3>
        </div>

        <div className="space-y-2">
          {categories.map((category) => (
            <div
              key={category.id}
              className={`rounded-lg border p-3 ${selectedCategoryId === category.id ? 'border-primary bg-primary/5' : ''}`}
            >
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => setSelectedCategoryId(category.id)}
                >
                  <p className="font-medium">{inventoryCategoryLabel(category, subcategories)}</p>
                  <p className="text-xs text-muted-foreground">Posicion {category.position}</p>
                </button>
                {canWrite ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const next = window.prompt('Nuevo nombre de categoria', category.name)
                        if (!next?.trim()) return
                        void updateInventoryCategoryRequest(category.id, { name: next.trim() }).then(invalidate)
                      }}
                    >
                      Renombrar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => removeCategoryMutation.mutate(category.id)}
                    >
                      Eliminar
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {canWrite ? (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              createCategoryMutation.mutate()
            }}
          >
            <Input
              value={categoryName}
              onChange={(event) => setCategoryName(event.target.value)}
              placeholder="Nueva categoria"
            />
            <Button type="submit" disabled={!categoryName.trim() || createCategoryMutation.isPending}>
              Agregar
            </Button>
          </form>
        ) : null}
      </section>

      <section className="space-y-4 rounded-xl border bg-card p-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">Subcategorias</h3>
          <p className="text-xs text-muted-foreground">
            {selectedCategoryId
              ? 'Gestiona las subcategorias de la categoria seleccionada.'
              : 'Selecciona una categoria para ver o crear subcategorias.'}
          </p>
        </div>

        <div className="space-y-2">
          {selectedCategoryId ? (
            scopedSubcategories.length > 0 ? (
              scopedSubcategories.map((subcategory) => (
                <div key={subcategory.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="font-medium">{subcategory.name}</p>
                    <p className="text-xs text-muted-foreground">Posicion {subcategory.position}</p>
                  </div>
                  {canWrite ? (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const next = window.prompt('Nuevo nombre de subcategoria', subcategory.name)
                          if (!next?.trim()) return
                          void updateInventorySubcategoryRequest(subcategory.id, { name: next.trim() }).then(invalidate)
                        }}
                      >
                        Renombrar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => removeSubcategoryMutation.mutate(subcategory.id)}
                      >
                        Eliminar
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Sin subcategorias.</p>
            )
          ) : (
            <p className="text-sm text-muted-foreground">Sin categoria seleccionada.</p>
          )}
        </div>

        {canWrite ? (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              createSubcategoryMutation.mutate()
            }}
          >
            <Input
              value={subcategoryName}
              onChange={(event) => setSubcategoryName(event.target.value)}
              placeholder="Nueva subcategoria"
              disabled={!selectedCategoryId}
            />
            <Button
              type="submit"
              disabled={!selectedCategoryId || !subcategoryName.trim() || createSubcategoryMutation.isPending}
            >
              Agregar
            </Button>
          </form>
        ) : null}

        {createCategoryMutation.error ? <p className="text-sm text-destructive">{createCategoryMutation.error.message}</p> : null}
        {createSubcategoryMutation.error ? <p className="text-sm text-destructive">{createSubcategoryMutation.error.message}</p> : null}
        {removeCategoryMutation.error ? <p className="text-sm text-destructive">{removeCategoryMutation.error.message}</p> : null}
        {removeSubcategoryMutation.error ? <p className="text-sm text-destructive">{removeSubcategoryMutation.error.message}</p> : null}
      </section>
    </div>
  )
}
