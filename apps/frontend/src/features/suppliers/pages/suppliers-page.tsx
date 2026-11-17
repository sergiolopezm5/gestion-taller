import { SuppliersSubnav } from '@/features/suppliers/components/suppliers-subnav'
import { SectionWithSubnavLayout } from '@/shared/ui/section-with-subnav-layout'

export function SuppliersPage() {
  return (
    <SectionWithSubnavLayout
      title="Proveedores"
      description="Compras, recepciones y facturas de proveedor."
      subnav={<SuppliersSubnav />}
    />
  )
}
