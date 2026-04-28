import { MoreVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { PurchaseOrder } from '@/features/purchaseOrders/model/types'
import { formatDateOnly } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'

export function PurchaseOrdersList({
  items,
  canWrite,
  onCreate,
  onEdit,
  onViewDetail,
  onConfirm,
  onDelete,
}: {
  items: PurchaseOrder[]
  canWrite: boolean
  onCreate: () => void
  onEdit: (item: PurchaseOrder) => void
  onViewDetail: (item: PurchaseOrder) => void
  onConfirm: (item: PurchaseOrder) => void
  onDelete: (item: PurchaseOrder) => void
}) {
  const isMobile = useIsMobile()

  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin pedidos de compra"
        subtitle="Crea el primer pedido para agrupar materiales a proveedor."
        action={canWrite ? <Button onClick={onCreate}>Nuevo pedido</Button> : undefined}
      />
    )
  }

  if (isMobile) {
    return (
      <div className="space-y-2">
        {canWrite ? <Button onClick={onCreate}>Nuevo pedido</Button> : null}
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-start justify-between rounded-lg border bg-card p-3 active:bg-muted/30"
            onClick={() => onViewDetail(item)}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium">{item.internalNumber}</p>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {item.status}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {item.supplier?.name ?? '-'}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatDateOnly(item.orderedAt)} · {item.lines.length} líneas
              </p>
            </div>
            <div onClick={(e) => e.stopPropagation()}>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon">
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => onViewDetail(item)}>
                    Ver detalle
                  </DropdownMenuItem>
                  {canWrite ? (
                    <DropdownMenuItem onClick={() => onEdit(item)}>
                      Editar
                    </DropdownMenuItem>
                  ) : null}
                  {canWrite && item.status === 'DRAFT' ? (
                    <DropdownMenuItem onClick={() => onConfirm(item)}>
                      Confirmar
                    </DropdownMenuItem>
                  ) : null}
                  {canWrite ? (
                    <DropdownMenuItem
                      onClick={() => onDelete(item)}
                      className="text-red-600 focus:text-red-600"
                    >
                      Eliminar
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {canWrite ? <Button onClick={onCreate}>Nuevo pedido</Button> : null}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Interno</th>
              <th className="px-3 py-2">Nº proveedor</th>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2">Materiales</th>
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                className="cursor-pointer border-t hover:bg-muted/20"
                onClick={() => onViewDetail(item)}
              >
                <td className="px-3 py-2 font-medium">{item.internalNumber}</td>
                <td className="px-3 py-2">{item.supplierOrderNumber ?? '-'}</td>
                <td className="px-3 py-2">{item.supplier?.name ?? item.supplierId}</td>
                <td className="px-3 py-2">{item.status}</td>
                <td className="px-3 py-2">{formatDateOnly(item.orderedAt)}</td>
                <td className="px-3 py-2">
                  {item.lines.length} /{' '}
                  {
                    item.lines.filter(
                      (line) => Number(line.receivedQuantity ?? 0) >= Number(line.quantity),
                    ).length
                  }{' '}
                  recibidas
                </td>
                <td
                  className="px-3 py-2 text-right"
                  onClick={(event) => event.stopPropagation()}
                >
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => onViewDetail(item)}>
                        Ver detalle
                      </DropdownMenuItem>
                      {canWrite ? (
                        <DropdownMenuItem onClick={() => onEdit(item)}>
                          Editar
                        </DropdownMenuItem>
                      ) : null}
                      {canWrite && item.status === 'DRAFT' ? (
                        <DropdownMenuItem onClick={() => onConfirm(item)}>
                          Confirmar
                        </DropdownMenuItem>
                      ) : null}
                      {canWrite ? (
                        <DropdownMenuItem
                          onClick={() => onDelete(item)}
                          className="text-red-600 focus:text-red-600"
                        >
                          Eliminar
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
