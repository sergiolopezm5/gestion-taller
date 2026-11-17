import { DocumentsSubnav } from '@/features/documents/components/documents-subnav'
import { SectionWithSubnavLayout } from '@/shared/ui/section-with-subnav-layout'

export function DocumentsPage() {
  return (
    <SectionWithSubnavLayout
      title="Documentos"
      description="Presupuestos, órdenes y facturación del taller."
      subnav={<DocumentsSubnav />}
    />
  )
}
