import { useQuery } from '@tanstack/react-query'
import { getInventoryCategoriesRequest, getInventorySubcategoriesRequest } from '@/features/inventory/api/inventory-api'
import { queryKeys } from '@/shared/api/query-keys'

export function useInventoryLookup() {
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

  function getCategoryName(id: string | null | undefined): string {
    if (!id) return '-'
    return categories.find((c) => c.id === id)?.name ?? '-'
  }

  function getSubcategoryName(id: string | null | undefined): string {
    if (!id) return '-'
    return subcategories.find((s) => s.id === id)?.name ?? '-'
  }

  return { categories, subcategories, getCategoryName, getSubcategoryName }
}
