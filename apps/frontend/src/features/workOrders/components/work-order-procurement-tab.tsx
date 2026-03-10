import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { getWorkOrderProcurementSummaryRequest } from '@/features/workOrders/api/work-orders-api'
import { queryKeys } from '@/shared/api/query-keys'
import { formatDateOnly, formatDecimal } from '@/shared/lib/format'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'

function lineStatusBadge(status: string) {
  switch (status) {
    case 'RECEIVED':
      return 'bg-emerald-100 text-emerald-800'
    case 'PARTIAL':
      return 'bg-amber-100 text-amber-800'
    case 'CANCELLED':
      return 'bg-rose-100 text-rose-800'
    default:
      return 'bg-slate-100 text-slate-700'
  }
}

function lineStatusLabel(status: string) {
  switch (status) {
    case 'RECEIVED':
      return 'recibido'
    case 'PARTIAL':
      return 'parcial'
    case 'CANCELLED':
      return 'cancelado'
    default:
      return 'pendiente'
  }
}

export function WorkOrderProcurementTab({
  workOrderId,
  canCreatePurchaseRequest,
  onCreatePurchaseRequest,
}: {
  workOrderId: string
  canCreatePurchaseRequest: boolean
  onCreatePurchaseRequest: () => void
}) {
  const summaryQuery = useQuery({
    queryKey: queryKeys.workOrderProcurementSummary(workOrderId),
    queryFn: () => getWorkOrderProcurementSummaryRequest(workOrderId),
    enabled: Boolean(workOrderId),
  })

  if (summaryQuery.isLoading) {
    return <LoadingState label="Cargando compras relacionadas..." />
  }

  if (summaryQuery.error) {
    return <ErrorState message={summaryQuery.error.message} />
  }

  const purchaseRequests = summaryQuery.data?.purchaseRequests ?? []
  const purchaseOrders = summaryQuery.data?.purchaseOrders ?? []
  const linkedOrderIds = new Set(
    purchaseRequests.flatMap((request) =>
      request.lines.flatMap((line) =>
        line.linkedPurchaseOrders.map((order) => order.id),
      ),
    ),
  )
  const orphanOrders = purchaseOrders.filter((order) => !linkedOrderIds.has(order.id))

  if (purchaseRequests.length === 0 && orphanOrders.length === 0) {
    return (
      <section className="space-y-4">
        {canCreatePurchaseRequest ? (
          <div className="flex justify-end">
            <Button onClick={onCreatePurchaseRequest}>+ Solicitud de compra</Button>
          </div>
        ) : null}
        <EmptyState
          title="Sin compras relacionadas"
          subtitle="Cuando esta OT tenga solicitudes o pedidos, aparecerán aquí."
          action={
            canCreatePurchaseRequest ? (
              <Button onClick={onCreatePurchaseRequest}>+ Solicitud de compra</Button>
            ) : undefined
          }
        />
      </section>
    )
  }

  return (
    <section className="space-y-4">
      {canCreatePurchaseRequest ? (
        <div className="flex justify-end">
          <Button onClick={onCreatePurchaseRequest}>+ Solicitud de compra</Button>
        </div>
      ) : null}

      {purchaseRequests.map((request) => (
        <article key={request.id} className="rounded-2xl border bg-white p-4 shadow-sm">
          <div className="mb-3 grid gap-2 md:grid-cols-4">
            <HeaderInfo label="Solicitud" value={request.internalNumber} />
            <HeaderInfo label="Estado" value={request.status} />
            <HeaderInfo label="Solicitada" value={formatDateOnly(request.requestedAt ?? request.createdAt)} />
            <HeaderInfo label="Creada" value={formatDateOnly(request.createdAt)} />
          </div>

          {request.notes ? (
            <p className="mb-3 rounded-lg border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
              {request.notes}
            </p>
          ) : null}

          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-muted/40 text-left">
                <tr>
                  <th className="px-3 py-2">Referencia</th>
                  <th className="px-3 py-2">Material</th>
                  <th className="px-3 py-2">Solicitada</th>
                  <th className="px-3 py-2">Pedida</th>
                  <th className="px-3 py-2">Recibida</th>
                  <th className="px-3 py-2">Pendiente</th>
                  <th className="px-3 py-2">Estado línea</th>
                  <th className="px-3 py-2">Pedidos</th>
                </tr>
              </thead>
              <tbody>
                {request.lines.map((line) => (
                  <tr key={line.id} className="border-t align-top">
                    <td className="px-3 py-2">{line.estimatedReference ?? '-'}</td>
                    <td className="px-3 py-2 font-medium">{line.description}</td>
                    <td className="px-3 py-2">{formatDecimal(line.requestedQuantity, 3)}</td>
                    <td className="px-3 py-2">{formatDecimal(line.orderedQuantity, 3)}</td>
                    <td className="px-3 py-2">{formatDecimal(line.receivedQuantity, 3)}</td>
                    <td className="px-3 py-2">{formatDecimal(line.pendingQuantity, 3)}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${lineStatusBadge(line.status)}`}>
                        {lineStatusLabel(line.status)}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {line.linkedPurchaseOrders.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {line.linkedPurchaseOrders.map((order) => (
                            <span key={order.id} className="inline-flex rounded-full border bg-muted/20 px-2 py-0.5 text-xs">
                              {order.internalNumber}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Sin pedido</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ))}

      {orphanOrders.map((order) => (
        <article key={order.id} className="rounded-2xl border border-dashed bg-white p-4 shadow-sm">
          <div className="mb-3 grid gap-2 md:grid-cols-4">
            <HeaderInfo label="Solicitud" value="Sin solicitud" />
            <HeaderInfo label="Pedido" value={order.internalNumber} />
            <HeaderInfo label="Estado" value={order.status} />
            <HeaderInfo label="Fecha" value={formatDateOnly(order.orderedAt)} />
          </div>

          {order.notes ? (
            <p className="mb-3 rounded-lg border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
              {order.notes}
            </p>
          ) : null}

          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="bg-muted/40 text-left">
                <tr>
                  <th className="px-3 py-2">Referencia</th>
                  <th className="px-3 py-2">Material</th>
                  <th className="px-3 py-2">Pedida</th>
                  <th className="px-3 py-2">Recibida</th>
                  <th className="px-3 py-2">Pendiente</th>
                  <th className="px-3 py-2">Estado línea</th>
                </tr>
              </thead>
              <tbody>
                {order.lines.map((line) => (
                  <tr key={line.id} className="border-t align-top">
                    <td className="px-3 py-2">{line.estimatedReferenceSnapshot ?? '-'}</td>
                    <td className="px-3 py-2 font-medium">{line.nameSnapshot}</td>
                    <td className="px-3 py-2">{formatDecimal(line.orderedQuantity, 3)}</td>
                    <td className="px-3 py-2">{formatDecimal(line.receivedQuantity, 3)}</td>
                    <td className="px-3 py-2">{formatDecimal(line.pendingQuantity, 3)}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${lineStatusBadge(line.status)}`}>
                        {lineStatusLabel(line.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ))}
    </section>
  )
}

function HeaderInfo({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-2">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-medium">{value}</p>
    </div>
  )
}
