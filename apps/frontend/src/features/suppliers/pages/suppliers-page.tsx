import { SuppliersSubnav } from '@/features/suppliers/components/suppliers-subnav'
import { SectionWithSubnavLayout } from '@/shared/ui/section-with-subnav-layout'

export function SuppliersPage() {
  return (
    <SectionWithSubnavLayout
      title="Proveedores"
      description="Gestiona proveedores, compras, recepciones y facturas vinculadas."
      subnav={<SuppliersSubnav />}
    />
  )
}
