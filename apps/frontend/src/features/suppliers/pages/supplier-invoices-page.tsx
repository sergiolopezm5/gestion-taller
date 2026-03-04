import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getGoodsReceiptsRequest } from '@/features/goodsReceipts/api/goods-receipts-api'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { getSupplierInvoicesRequest } from '@/features/supplierInvoices/api/supplier-invoices-api'
import { LinkReceiptsDialog } from '@/features/supplierInvoices/components/link-receipts-dialog'
import { SupplierInvoiceEditorDialog } from '@/features/supplierInvoices/components/supplier-invoice-editor-dialog'
import { SupplierInvoicesList } from '@/features/supplierInvoices/components/supplier-invoices-list'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function SupplierInvoicesPage() {
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [invoiceToLink, setInvoiceToLink] = useState<SupplierInvoice | null>(null)

  const invoicesQuery = useQuery({
    queryKey: queryKeys.supplierInvoices,
    queryFn: getSupplierInvoicesRequest,
  })
  const goodsReceiptsQuery = useQuery({
    queryKey: queryKeys.goodsReceipts,
    queryFn: getGoodsReceiptsRequest,
    enabled: Boolean(invoiceToLink),
  })

  if (invoicesQuery.isLoading) {
    return <LoadingState label="Cargando facturas de proveedor..." />
  }

  if (invoicesQuery.error) {
    return <ErrorState message={invoicesQuery.error.message} />
  }

  return (
    <>
      <SupplierInvoiceEditorDialog open={isDialogOpen} canWrite onOpenChange={setIsDialogOpen} />
      <LinkReceiptsDialog
        open={Boolean(invoiceToLink)}
        canWrite
        invoice={invoiceToLink}
        receipts={goodsReceiptsQuery.data ?? []}
        onOpenChange={(open) => {
          if (!open) setInvoiceToLink(null)
        }}
      />

      <InventoryTabShell
        title="Facturas de proveedor"
        description="Alta de factura y enlace de recepciones compatibles."
      >
        <SupplierInvoicesList
          items={invoicesQuery.data ?? []}
          canWrite
          onCreate={() => setIsDialogOpen(true)}
          onLinkReceipts={(item) => setInvoiceToLink(item)}
        />
      </InventoryTabShell>
    </>
  )
}
