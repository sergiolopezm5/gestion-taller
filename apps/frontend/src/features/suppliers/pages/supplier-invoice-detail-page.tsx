import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { getSupplierInvoiceRequest } from '@/features/supplierInvoices/api/supplier-invoices-api'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { queryKeys } from '@/shared/api/query-keys'
import { formatCurrency, formatDateOnly, formatDecimal } from '@/shared/lib/format'
import { useMobileDetailTopbar } from '@/shared/ui/app-shell/mobile-detail-topbar'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { getErrorMessage } from '@/shared/api/http-client'

export function SupplierInvoiceDetailPage() {
  const navigate = useNavigate()
  const params = useParams<{ id: string }>()
  const id = params.id ?? ''

  const detailQuery = useQuery({
    queryKey: queryKeys.supplierInvoiceDetail(id),
    queryFn: () => getSupplierInvoiceRequest(id),
    enabled: Boolean(id),
  })

  useMobileDetailTopbar(
    detailQuery.data?.internalNumber,
  )

  const totals = useMemo(() => {
    const lines = detailQuery.data?.lines ?? []
    return lines.reduce(
      (acc, line) => {
        const net = Number(line.totalNet ?? 0)
        const taxPercent = Number(line.supplierTaxPercent ?? 0)
        const tax = net * (taxPercent / 100)
        acc.net += net
        acc.tax += tax
        acc.gross += net + tax
        return acc
      },
      { net: 0, tax: 0, gross: 0 },
    )
  }, [detailQuery.data?.lines])

  if (!id) {
    return <ErrorState message="Falta el id de la factura." />
  }

  if (detailQuery.isLoading) {
    return <LoadingState label="Cargando detalle de factura..." />
  }

  if (detailQuery.error || !detailQuery.data) {
    return <ErrorState message={(detailQuery.error ? getErrorMessage(detailQuery.error) : undefined) ?? 'No se pudo cargar la factura.'} />
  }

  const invoice = detailQuery.data
  const hasLines = (invoice.lines?.length ?? 0) > 0

  return (
    <InventoryTabShell
      title={`Factura ${invoice.internalNumber}`}
      description="Detalle de líneas, albaranes vinculados y conciliación."
      mobileCompact
      actions={
        <Button variant="outline" onClick={() => navigate('/suppliers/invoices')}>
          <ArrowLeft className="h-4 w-4" />
          Volver a facturas
        </Button>
      }
    >
      <div className="grid gap-3 md:grid-cols-6">
        <Info label="Proveedor" value={invoice.supplier?.name ?? '-'} />
        <Info label="Factura proveedor" value={invoice.invoiceNumber ?? '-'} />
        <Info label="Fecha" value={formatDateOnly(invoice.invoiceDate)} />
        <Info label="Conciliación" value={invoice.reconciliationStatus ?? 'PENDING'} />
        <Info label="Líneas" value={String(invoice.lines?.length ?? 0)} />
        <Info label="Albaranes" value={String(invoice.receipts?.length ?? 0)} />
      </div>

      <div className="space-y-2 rounded-lg border bg-muted/20 p-3 text-sm">
        <p className="font-medium text-foreground">Albaranes vinculados</p>
        {invoice.receipts && invoice.receipts.length > 0 ? (
          <ul className="space-y-1">
            {invoice.receipts.map((receipt) => (
              <li key={receipt.id}>
                <Link className="text-primary hover:underline" to={`/suppliers/goods-receipts/${receipt.goodsReceiptId}`}>
                  {receipt.goodsReceipt?.internalNumber ?? receipt.goodsReceiptId}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Sin albaranes vinculados.</p>
        )}
      </div>

      {hasLines ? (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[1220px] text-sm">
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
                <th className="px-3 py-2">Total bruto</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines?.map((line) => {
                const taxPercent = Number(line.supplierTaxPercent ?? 0)
                const gross = Number(line.totalNet ?? 0) * (1 + taxPercent / 100)

                return (
                  <tr key={line.id} className="border-t">
                    <td className="px-3 py-2">{line.oemReferenceSnapshot ?? '-'}</td>
                    <td className="px-3 py-2 font-medium">{line.nameSnapshot}</td>
                    <td className="px-3 py-2">{line.supplierReferenceSnapshot ?? '-'}</td>
                    <td className="px-3 py-2">{formatDecimal(line.quantity, 3)}</td>
                    <td className="px-3 py-2">{formatCurrency(line.unitCost)}</td>
                    <td className="px-3 py-2">{formatDecimal(line.supplierDiscountPercent, 2)}</td>
                    <td className="px-3 py-2">{formatDecimal(line.supplierTaxPercent, 2)}</td>
                    <td className="px-3 py-2">{formatCurrency(line.unitCostNet)}</td>
                    <td className="px-3 py-2">{formatCurrency(line.totalNet)}</td>
                    <td className="px-3 py-2">{formatCurrency(gross)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-3">
        <Info label="Total neto" value={formatCurrency(hasLines ? totals.net : invoice.totalNet)} />
        <Info label="Total impuesto" value={formatCurrency(hasLines ? totals.tax : invoice.totalTax)} />
        <Info label="Total bruto" value={formatCurrency(hasLines ? totals.gross : invoice.totalGross)} />
      </div>

      {invoice.reconciliationDiff ? (
        <pre className="max-h-72 overflow-auto rounded-lg border bg-muted/20 p-3 text-xs">
          {JSON.stringify(invoice.reconciliationDiff, null, 2)}
        </pre>
      ) : null}
    </InventoryTabShell>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-2">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-medium">{value}</p>
    </div>
  )
}
