import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { getPurchaseOrderRequest } from '@/features/purchaseOrders/api/purchase-orders-api'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { queryKeys } from '@/shared/api/query-keys'
import { formatCurrency, formatDateOnly, formatDecimal } from '@/shared/lib/format'
import { useMobileDetailTopbar } from '@/shared/ui/app-shell/mobile-detail-topbar'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { getErrorMessage } from '@/shared/api/http-client'

function getLineStatus(ordered: number, received: number, isCancelled: boolean) {
  if (isCancelled) return { label: 'cancelado', className: 'bg-rose-100 text-rose-800' }
  if (received >= ordered) return { label: 'recibido', className: 'bg-emerald-100 text-emerald-800' }
  if (received > 0) return { label: 'parcial', className: 'bg-amber-100 text-amber-800' }
  return { label: 'pendiente', className: 'bg-slate-100 text-slate-700' }
}

export function SupplierPurchaseOrderDetailPage() {
  const navigate = useNavigate()
  const params = useParams<{ id: string }>()
  const id = params.id ?? ''

  const detailQuery = useQuery({
    queryKey: queryKeys.purchaseOrderDetail(id),
    queryFn: () => getPurchaseOrderRequest(id),
    enabled: Boolean(id),
  })

  useMobileDetailTopbar(
    detailQuery.data?.internalNumber,
  )

  if (!id) {
    return <ErrorState message="Falta el id del pedido." />
  }

  if (detailQuery.isLoading) {
    return <LoadingState label="Cargando detalle del pedido..." />
  }

  if (detailQuery.error || !detailQuery.data) {
    return <ErrorState message={(detailQuery.error ? getErrorMessage(detailQuery.error) : undefined) ?? 'No se pudo cargar el pedido.'} />
  }

  const order = detailQuery.data

  return (
    <InventoryTabShell
      title={`Pedido ${order.internalNumber}`}
      description="Comparativa por línea entre cantidad pedida y recibida."
      mobileCompact
      actions={
        <Button variant="outline" onClick={() => navigate('/suppliers/purchase-orders')}>
          <ArrowLeft className="h-4 w-4" />
          Volver a pedidos
        </Button>
      }
    >
      <div className="grid gap-3 md:grid-cols-5">
        <Info label="Estado" value={order.status} />
        <Info label="Proveedor" value={order.supplier?.name ?? '-'} />
        <Info label="Nº proveedor" value={order.supplierOrderNumber ?? '-'} />
        <Info label="Fecha pedido" value={formatDateOnly(order.orderedAt)} />
        <Info label="Recepciones" value={String(order.goodsReceipts?.length ?? 0)} />
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[1320px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Referencia</th>
              <th className="px-3 py-2">Material</th>
              <th className="px-3 py-2">Ref proveedor</th>
              <th className="px-3 py-2">Cantidad pedida</th>
              <th className="px-3 py-2">Cantidad recibida</th>
              <th className="px-3 py-2">Pendiente</th>
              <th className="px-3 py-2">Precio unitario</th>
              <th className="px-3 py-2">Total neto</th>
              <th className="px-3 py-2">Estado línea</th>
              <th className="px-3 py-2">Recepciones (albarán | cantidad | fecha)</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => {
              const ordered = Number(line.quantity)
              const received = Number(line.receivedQuantity ?? 0)
              const pending = Math.max(ordered - received, 0)
              const unitCost = Number(line.unitCost ?? 0)
              const discount = Number(line.supplierDiscountPercent ?? 0)
              const unitNet = unitCost * (1 - discount / 100)
              const totalNet = unitNet * ordered
              const status = getLineStatus(ordered, received, order.status === 'CANCELLED')

              return (
                <tr key={line.id} className="border-t align-top">
                  <td className="px-3 py-2">{line.estimatedReferenceSnapshot ?? line.oemReferenceSnapshot ?? '-'}</td>
                  <td className="px-3 py-2 font-medium">{line.nameSnapshot}</td>
                  <td className="px-3 py-2">{line.supplierReferenceSnapshot ?? '-'}</td>
                  <td className="px-3 py-2">{formatDecimal(ordered, 3)}</td>
                  <td className="px-3 py-2">{formatDecimal(received, 3)}</td>
                  <td className="px-3 py-2">{formatDecimal(pending, 3)}</td>
                  <td className="px-3 py-2">{formatCurrency(unitNet)}</td>
                  <td className="px-3 py-2">{formatCurrency(totalNet)}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${status.className}`}>
                      {status.label}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    {line.goodsReceiptLines && line.goodsReceiptLines.length > 0 ? (
                      <div className="space-y-1">
                        {line.goodsReceiptLines.map((receiptLine) => (
                          <p key={receiptLine.id} className="text-xs">
                            <Link
                              to={`/suppliers/goods-receipts/${receiptLine.goodsReceiptId}`}
                              className="text-primary hover:underline"
                            >
                              {receiptLine.goodsReceipt.internalNumber}
                            </Link>{' '}
                            | {formatDecimal(receiptLine.quantity, 3)} |{' '}
                            {formatDateOnly(receiptLine.goodsReceipt.receivedAt)}
                          </p>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Sin recepciones</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {order.notes ? (
        <div className="rounded-lg border bg-muted/20 p-3 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">Notas</p>
          <p>{order.notes}</p>
        </div>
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
