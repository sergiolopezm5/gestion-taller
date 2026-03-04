import { useAuth } from '@/features/auth/model/auth-store'
import { InventoryCatalogSection } from '@/features/inventory/components/inventory-catalog-section'

export function InventoryTiresPage() {
  const { user } = useAuth()

  return <InventoryCatalogSection mode="tires" canWrite={user?.role === 'ADMIN'} />
}
