import { InventorySubnav } from '@/features/inventory/components/inventory-subnav'
import { SectionWithSubnavLayout } from '@/shared/ui/section-with-subnav-layout'

export function InventoryPage() {
  return (
    <SectionWithSubnavLayout
      title="Inventario"
      description="Catálogo, existencias y alertas de stock."
      subnav={<InventorySubnav />}
    />
  )
}
