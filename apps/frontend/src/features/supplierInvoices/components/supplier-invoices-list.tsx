import { Button } from '@/components/ui/button'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import { formatDate } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

export function SupplierInvoicesList({
  items,
  canWrite,
  onCreate,
  onLinkReceipts,
}: {
  items: SupplierInvoice[]
  canWrite: boolean
  onCreate: () => void
  onLinkReceipts: (item: SupplierInvoice) => void
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin facturas de proveedor"
        subtitle="Crea una factura y vincula sus recepciones."
        action={canWrite ? <Button onClick={onCreate}>Nueva factura</Button> : undefined}
      />
    )
  }

  return (
    <div className="space-y-4">
      {canWrite ? <Button onClick={onCreate}>Nueva factura</Button> : null}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Factura</th>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2">Recepciones</th>
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t">
                <td className="px-3 py-2 font-medium">{item.invoiceNumber}</td>
                <td className="px-3 py-2">{item.supplierId}</td>
                <td className="px-3 py-2">{formatDate(item.invoiceDate)}</td>
                <td className="px-3 py-2">{item.receipts?.length ?? 0}</td>
                <td className="px-3 py-2 text-right">
                  {canWrite ? (
                    <Button size="sm" variant="outline" onClick={() => onLinkReceipts(item)}>
                      Vincular recepciones
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Solo lectura</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
