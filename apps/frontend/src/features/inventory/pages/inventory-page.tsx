import { InventorySubnav } from '@/features/inventory/components/inventory-subnav'
import { SectionWithSubnavLayout } from '@/shared/ui/section-with-subnav-layout'

export function InventoryPage() {
  return (
    <SectionWithSubnavLayout
      title="Inventario profesional"
      description="Gestiona materiales, neumáticos, alertas de stock y accesos rápidos de inventario."
      subnav={<InventorySubnav />}
    />
  )
}
