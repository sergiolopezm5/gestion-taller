import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { getGoodsReceiptRequest } from '@/features/goodsReceipts/api/goods-receipts-api'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { queryKeys } from '@/shared/api/query-keys'
import { formatCurrency, formatDateOnly, formatDecimal } from '@/shared/lib/format'
import { useMobileDetailTopbar } from '@/shared/ui/app-shell/mobile-detail-topbar'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { getErrorMessage } from '@/shared/api/http-client'

export function SupplierGoodsReceiptDetailPage() {
  const navigate = useNavigate()
  const params = useParams<{ id: string }>()
  const id = params.id ?? ''

  const detailQuery = useQuery({
    queryKey: queryKeys.goodsReceiptDetail(id),
    queryFn: () => getGoodsReceiptRequest(id),
    enabled: Boolean(id),
  })

  useMobileDetailTopbar(
    detailQuery.data?.internalNumber,
  )

  if (!id) {
    return <ErrorState message="Falta el id del albarán." />
  }

  if (detailQuery.isLoading) {
    return <LoadingState label="Cargando detalle del albarán..." />
  }

  if (detailQuery.error || !detailQuery.data) {
    return <ErrorState message={(detailQuery.error ? getErrorMessage(detailQuery.error) : undefined) ?? 'No se pudo cargar el albarán.'} />
  }

  const receipt = detailQuery.data

  return (
    <InventoryTabShell
      title={`Albarán ${receipt.internalNumber}`}
      description="Detalle de recepción de material y trazabilidad documental."
      mobileCompact
      actions={
        <Button variant="outline" onClick={() => navigate('/suppliers/goods-receipts')}>
          <ArrowLeft className="h-4 w-4" />
          Volver a albaranes
        </Button>
      }
    >
      <div className="grid gap-3 md:grid-cols-5">
        <Info label="Proveedor" value={receipt.supplier?.name ?? '-'} />
        <Info label="Nº albarán proveedor" value={receipt.supplierDeliveryNoteNumber ?? '-'} />
        <Info
          label="Pedido"
          value={
            receipt.purchaseOrder?.id ? (
              <Link className="text-primary hover:underline" to={`/suppliers/purchase-orders/${receipt.purchaseOrder.id}`}>
                {receipt.purchaseOrder.internalNumber}
              </Link>
            ) : (
              '-'
            )
          }
        />
        <Info label="Fecha recepción" value={formatDateOnly(receipt.receivedAt)} />
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[1280px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Referencia</th>
              <th className="px-3 py-2">Material</th>
              <th className="px-3 py-2">Ref proveedor</th>
              <th className="px-3 py-2">Cantidad</th>
              <th className="px-3 py-2">Precio</th>
              <th className="px-3 py-2">Dto %</th>
              <th className="px-3 py-2">IVA %</th>
              <th className="px-3 py-2">P. unit. neto</th>
              <th className="px-3 py-2">Total neto</th>
              <th className="px-3 py-2">Trazabilidad</th>
            </tr>
          </thead>
          <tbody>
            {receipt.lines.map((line) => (
              <tr key={line.id} className="border-t align-top">
                <td className="px-3 py-2">{line.oemReferenceSnapshot ?? '-'}</td>
                <td className="px-3 py-2">
                  <p className="font-medium">{line.nameSnapshot}</p>
                  {line.isUnexpected ? (
                    <span className="text-xs uppercase tracking-wide text-amber-700">Línea inesperada</span>
                  ) : null}
                </td>
                <td className="px-3 py-2">{line.supplierReferenceSnapshot ?? '-'}</td>
                <td className="px-3 py-2">{formatDecimal(line.quantity, 3)}</td>
                <td className="px-3 py-2">{formatCurrency(line.unitCost)}</td>
                <td className="px-3 py-2">{formatDecimal(line.supplierDiscountPercent, 2)}</td>
                <td className="px-3 py-2">{formatDecimal(line.supplierTaxPercent, 2)}</td>
                <td className="px-3 py-2">{formatCurrency(line.unitCostNet)}</td>
                <td className="px-3 py-2">{formatCurrency(line.totalNet)}</td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  <p>
                    PO:{' '}
                    {line.purchaseOrderLine?.purchaseOrder?.id ? (
                      <Link
                        className="text-primary hover:underline"
                        to={`/suppliers/purchase-orders/${line.purchaseOrderLine.purchaseOrder.id}`}
                      >
                        {line.purchaseOrderLine.purchaseOrder.internalNumber}
                      </Link>
                    ) : (
                      '-'
                    )}
                  </p>
                  <p>
                    PR:{' '}
                    {line.purchaseRequestLine?.purchaseRequest?.id ? (
                      <Link
                        className="text-primary hover:underline"
                        to={`/suppliers/purchase-requests/${line.purchaseRequestLine.purchaseRequest.id}`}
                      >
                        {line.purchaseRequestLine.purchaseRequest.internalNumber}
                      </Link>
                    ) : (
                      '-'
                    )}
                  </p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 rounded-lg border bg-muted/20 p-3 text-sm">
        <p className="font-medium text-foreground">Facturas vinculadas</p>
        {receipt.supplierInvoiceLinks && receipt.supplierInvoiceLinks.length > 0 ? (
          <ul className="space-y-1">
            {receipt.supplierInvoiceLinks.map((link) => (
              <li key={link.id}>
                <Link className="text-primary hover:underline" to={`/suppliers/invoices/${link.supplierInvoiceId}`}>
                  {link.supplierInvoice?.internalNumber ?? link.supplierInvoiceId}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Sin facturas vinculadas.</p>
        )}
      </div>
    </InventoryTabShell>
  )
}

function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-2">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-medium">{value}</p>
    </div>
  )
}
