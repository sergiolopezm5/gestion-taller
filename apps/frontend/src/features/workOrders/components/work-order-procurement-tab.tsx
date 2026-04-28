import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getWorkOrderProcurementSummaryRequest } from '@/features/workOrders/api/work-orders-api'
import { queryKeys } from '@/shared/api/query-keys'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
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
      return 'bg-muted text-muted-foreground'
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

function matchesSearch(values: Array<string | null | undefined>, query: string) {
  if (!query) return true
  return values.join(' ').toLowerCase().includes(query)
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
  const isMobile = useIsMobile()
  const [search, setSearch] = useState('')

  const summaryQuery = useQuery({
    queryKey: queryKeys.workOrderProcurementSummary(workOrderId),
    queryFn: () => getWorkOrderProcurementSummaryRequest(workOrderId),
    enabled: Boolean(workOrderId),
  })

  const normalizedSearch = search.trim().toLowerCase()

  const filteredData = useMemo(() => {
    const purchaseRequests = (summaryQuery.data?.purchaseRequests ?? [])
      .map((request) => ({
        ...request,
        lines: request.lines.filter((line) =>
          matchesSearch(
            [
              request.internalNumber,
              request.status,
              request.notes,
              line.estimatedReference,
              line.description,
              ...line.linkedPurchaseOrders.map((order) => order.internalNumber),
            ],
            normalizedSearch,
          ),
        ),
      }))
      .filter(
        (request) =>
          request.lines.length > 0 ||
          matchesSearch([request.internalNumber, request.status, request.notes], normalizedSearch),
      )

    const linkedOrderIds = new Set(
      purchaseRequests.flatMap((request) =>
        request.lines.flatMap((line) => line.linkedPurchaseOrders.map((order) => order.id)),
      ),
    )

    const orphanOrders = (summaryQuery.data?.purchaseOrders ?? [])
      .filter((order) => !linkedOrderIds.has(order.id))
      .map((order) => ({
        ...order,
        lines: order.lines.filter((line) =>
          matchesSearch(
            [
              order.internalNumber,
              order.status,
              order.notes,
              order.supplier?.name,
              line.estimatedReferenceSnapshot,
              line.supplierReferenceSnapshot,
              line.nameSnapshot,
            ],
            normalizedSearch,
          ),
        ),
      }))
      .filter(
        (order) =>
          order.lines.length > 0 ||
          matchesSearch(
            [order.internalNumber, order.status, order.notes, order.supplier?.name],
            normalizedSearch,
          ),
      )

    return { purchaseRequests, orphanOrders }
  }, [normalizedSearch, summaryQuery.data])

  if (summaryQuery.isLoading) {
    return <LoadingState label="Cargando compras relacionadas..." />
  }

  if (summaryQuery.error) {
    return <ErrorState message={summaryQuery.error.message} />
  }

  const { purchaseRequests, orphanOrders } = filteredData

  if (purchaseRequests.length === 0 && orphanOrders.length === 0) {
    return (
      <section className="space-y-4">
        <Toolbar
          search={search}
          canCreatePurchaseRequest={canCreatePurchaseRequest}
          onCreatePurchaseRequest={onCreatePurchaseRequest}
          onSearchChange={setSearch}
        />
        <EmptyState
          title={normalizedSearch ? 'Sin resultados' : 'Sin compras relacionadas'}
          subtitle={
            normalizedSearch
              ? 'Ajusta la búsqueda para encontrar solicitudes, pedidos o líneas.'
              : 'Cuando esta OT tenga solicitudes o pedidos, aparecerán aquí.'
          }
          action={
            canCreatePurchaseRequest ? (
              <Button onClick={onCreatePurchaseRequest}>
                <Plus className="h-4 w-4" />
                Solicitud de compra
              </Button>
            ) : undefined
          }
        />
      </section>
    )
  }

  return (
    <section className="space-y-4">
      <Toolbar
        search={search}
        canCreatePurchaseRequest={canCreatePurchaseRequest}
        onCreatePurchaseRequest={onCreatePurchaseRequest}
        onSearchChange={setSearch}
      />

      {purchaseRequests.map((request) => (
        <article key={request.id} className="rounded-2xl border bg-white p-4 shadow-sm">
          <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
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

          {isMobile ? (
            <div className="space-y-2">
              {request.lines.map((line) => (
                <div key={line.id} className="rounded-lg border bg-card p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{line.description}</p>
                      {line.estimatedReference ? (
                        <p className="text-xs text-muted-foreground">{line.estimatedReference}</p>
                      ) : null}
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${lineStatusBadge(line.status)}`}>
                      {lineStatusLabel(line.status)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>Sol: {formatDecimal(line.requestedQuantity, 3)}</span>
                    <span>Ped: {formatDecimal(line.orderedQuantity, 3)}</span>
                    <span>Rec: {formatDecimal(line.receivedQuantity, 3)}</span>
                    <span>Pend: {formatDecimal(line.pendingQuantity, 3)}</span>
                  </div>
                  {line.linkedPurchaseOrders.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {line.linkedPurchaseOrders.map((order) => (
                        <span key={order.id} className="inline-flex rounded-full border bg-muted/20 px-2 py-0.5 text-xs">
                          {order.internalNumber}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full table-fixed text-sm">
                <colgroup>
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '24%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '14%' }} />
                  <col style={{ width: '14%' }} />
                </colgroup>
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
                      <td className="max-w-0 truncate px-3 py-2">{line.estimatedReference ?? '-'}</td>
                      <td className="max-w-0 truncate px-3 py-2 font-medium">{line.description}</td>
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
          )}
        </article>
      ))}

      {orphanOrders.map((order) => (
        <article key={order.id} className="rounded-2xl border border-dashed bg-white p-4 shadow-sm">
          <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
            <HeaderInfo label="Solicitud" value="Sin solicitud" />
            <HeaderInfo label="Pedido" value={order.internalNumber} />
            <HeaderInfo label="Estado" value={order.status} />
            <HeaderInfo label="Proveedor" value={order.supplier?.name ?? 'Sin proveedor'} />
          </div>

          {order.notes ? (
            <p className="mb-3 rounded-lg border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
              {order.notes}
            </p>
          ) : null}

          {isMobile ? (
            <div className="space-y-2">
              {order.lines.map((line) => (
                <div key={line.id} className="rounded-lg border bg-card p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{line.nameSnapshot}</p>
                      {line.estimatedReferenceSnapshot ? (
                        <p className="text-xs text-muted-foreground">{line.estimatedReferenceSnapshot}</p>
                      ) : null}
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${lineStatusBadge(line.status)}`}>
                      {lineStatusLabel(line.status)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>Ped: {formatDecimal(line.orderedQuantity, 3)}</span>
                    <span>Rec: {formatDecimal(line.receivedQuantity, 3)}</span>
                    <span>Pend: {formatDecimal(line.pendingQuantity, 3)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full table-fixed text-sm">
                <colgroup>
                  <col style={{ width: '15%' }} />
                  <col style={{ width: '35%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '14%' }} />
                </colgroup>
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
                      <td className="max-w-0 truncate px-3 py-2">{line.estimatedReferenceSnapshot ?? '-'}</td>
                      <td className="max-w-0 truncate px-3 py-2 font-medium">{line.nameSnapshot}</td>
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
          )}
        </article>
      ))}
    </section>
  )
}

function Toolbar({
  search,
  canCreatePurchaseRequest,
  onCreatePurchaseRequest,
  onSearchChange,
}: {
  search: string
  canCreatePurchaseRequest: boolean
  onCreatePurchaseRequest: () => void
  onSearchChange: (value: string) => void
}) {
  return (
    <div className="rounded-2xl border bg-white p-3 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar solicitud, pedido, proveedor, referencia o material..."
              className="pl-9 pr-9"
            />
            {search ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
                <span className="sr-only">Limpiar búsqueda</span>
              </button>
            ) : null}
          </div>
        </div>

        {canCreatePurchaseRequest ? (
          <Button onClick={onCreatePurchaseRequest}>
            <Plus className="h-4 w-4" />
            Solicitud de compra
          </Button>
        ) : null}
      </div>
    </div>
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
