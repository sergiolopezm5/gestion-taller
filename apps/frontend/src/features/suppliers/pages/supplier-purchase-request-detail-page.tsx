import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { getPurchaseRequestRequest } from '@/features/purchaseRequests/api/purchase-requests-api'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { queryKeys } from '@/shared/api/query-keys'
import { formatDateOnly, formatDecimal } from '@/shared/lib/format'
import { formatVehicleDisplay, formatWorkOrderDisplay } from '@/shared/lib/procurement-display'
import { useMobileDetailTopbar } from '@/shared/ui/app-shell/mobile-detail-topbar'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { getErrorMessage } from '@/shared/api/http-client'

function getLineStatus(ordered: number, received: number, requested: number) {
  if (received >= requested) return { label: 'recibido', className: 'bg-emerald-100 text-emerald-800' }
  if (received > 0) return { label: 'parcial', className: 'bg-amber-100 text-amber-800' }
  if (ordered > 0) return { label: 'pendiente recepción', className: 'bg-blue-100 text-blue-800' }
  return { label: 'pendiente pedido', className: 'bg-slate-100 text-slate-700' }
}

export function SupplierPurchaseRequestDetailPage() {
  const navigate = useNavigate()
  const params = useParams<{ id: string }>()
  const id = params.id ?? ''

  const detailQuery = useQuery({
    queryKey: queryKeys.purchaseRequestDetail(id),
    queryFn: () => getPurchaseRequestRequest(id),
    enabled: Boolean(id),
  })

  useMobileDetailTopbar(
    detailQuery.data?.internalNumber,
  )

  if (!id) {
    return <ErrorState message="Falta el id de la solicitud." />
  }

  if (detailQuery.isLoading) {
    return <LoadingState label="Cargando detalle de solicitud..." />
  }

  if (detailQuery.error || !detailQuery.data) {
    return <ErrorState message={(detailQuery.error ? getErrorMessage(detailQuery.error) : undefined) ?? 'No se pudo cargar la solicitud.'} />
  }

  const request = detailQuery.data

  return (
    <InventoryTabShell
      title={`Solicitud ${request.internalNumber}`}
      description="Detalle de materiales solicitados, conversión y recepciones por línea."
      mobileCompact
      actions={
        <Button variant="outline" onClick={() => navigate('/suppliers/purchase-requests')}>
          <ArrowLeft className="h-4 w-4" />
          Volver a solicitudes
        </Button>
      }
    >
      <div className="grid gap-3 md:grid-cols-4">
        <Info label="Estado" value={request.status} />
        <Info label="OT" value={formatWorkOrderDisplay(request.workOrder)} />
        <Info label="Vehículo" value={formatVehicleDisplay(request.vehicle)} />
        <Info label="Creada" value={formatDateOnly(request.createdAt)} />
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[1240px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Referencia</th>
              <th className="px-3 py-2">Material</th>
              <th className="px-3 py-2">Solicitado</th>
              <th className="px-3 py-2">Pedido</th>
              <th className="px-3 py-2">Recibido</th>
              <th className="px-3 py-2">Pendiente</th>
              <th className="px-3 py-2">Estado línea</th>
              <th className="px-3 py-2">Recepciones (albarán | cantidad | fecha)</th>
            </tr>
          </thead>
          <tbody>
            {request.lines.map((line) => {
              const requested = Number(line.quantity)
              const ordered = Number(line.orderedQuantity)
              const received = Number(line.receivedQuantity)
              const pending = Math.max(requested - received, 0)
              const status = getLineStatus(ordered, received, requested)

              return (
                <tr key={line.id} className="border-t align-top">
                  <td className="px-3 py-2">{line.estimatedReference ?? '-'}</td>
                  <td className="px-3 py-2">
                    <p className="font-medium">{line.description}</p>
                    {line.notes ? <p className="text-xs text-muted-foreground">{line.notes}</p> : null}
                  </td>
                  <td className="px-3 py-2">{formatDecimal(requested, 3)}</td>
                  <td className="px-3 py-2">{formatDecimal(ordered, 3)}</td>
                  <td className="px-3 py-2">{formatDecimal(received, 3)}</td>
                  <td className="px-3 py-2">{formatDecimal(pending, 3)}</td>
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
