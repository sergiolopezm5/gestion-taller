import { useAuth } from '@/features/auth/model/auth-store'
import { InventoryCatalogSection } from '@/features/inventory/components/inventory-catalog-section'

export function InventoryMaterialsPage() {
  const { user } = useAuth()

  return <InventoryCatalogSection mode="materials" canWrite={user?.role === 'ADMIN'} />
}
