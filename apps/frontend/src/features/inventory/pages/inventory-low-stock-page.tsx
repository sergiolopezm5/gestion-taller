import { useAuth } from '@/features/auth/model/auth-store'
import { InventoryLowStockSection } from '@/features/inventory/components/inventory-low-stock-section'

export function InventoryLowStockPage() {
  const { user } = useAuth()

  return <InventoryLowStockSection canWrite={user?.role === 'ADMIN'} />
}
