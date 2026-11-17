import { ClipboardPlus, MoreVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { PurchaseRequest } from '@/features/purchaseRequests/model/types'
import {
  formatPurchaseRequestStatus,
  purchaseRequestStatusClassName,
} from '@/features/purchaseRequests/model/status'
import { formatDateOnly } from '@/shared/lib/format'
import { formatVehicleDisplay, formatWorkOrderDisplay } from '@/shared/lib/procurement-display'
import { EmptyState } from '@/shared/ui/states'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { PageToolbar } from '@/shared/ui/page-toolbar'

export function PurchaseRequestsList({
  items,
  canManage,
  canConvert,
  canDelete,
  onCreate,
  onEdit,
  onViewDetail,
  onConvert,
  onDelete,
}: {
  items: PurchaseRequest[]
  canManage: boolean
  canConvert: boolean
  canDelete: boolean
  onCreate: () => void
  onEdit: (item: PurchaseRequest) => void
  onViewDetail: (item: PurchaseRequest) => void
  onConvert: (item: PurchaseRequest) => void
  onDelete: (item: PurchaseRequest) => void
}) {
  const isMobile = useIsMobile()

  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin solicitudes de compra"
        subtitle="Crea la primera solicitud para agrupar necesidades de OT."
        action={canManage && !isMobile ? <Button onClick={onCreate}>Nueva solicitud</Button> : undefined}
      />
    )
  }

  if (isMobile) {
    return (
      <div className="space-y-2">
        {items.map((item) => {
          const canConvertItem =
            canConvert &&
            item.status !== 'RECEIVED' &&
            item.status !== 'CANCELLED' &&
            item.lines.some((line) => Number(line.quantity) > Number(line.orderedQuantity))

          return (
            <div
              key={item.id}
              className="flex min-h-11 items-start justify-between rounded-surface border bg-card p-3 shadow-card active:bg-muted/30"
              onClick={() => onViewDetail(item)}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium">{item.internalNumber}</p>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${purchaseRequestStatusClassName(item.status)}`}>
                    {formatPurchaseRequestStatus(item.status)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  OT: {formatWorkOrderDisplay(item.workOrder)} · {formatVehicleDisplay(item.vehicle)}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">{formatDateOnly(item.createdAt)}</p>
              </div>
              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                {canConvertItem ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Convertir a pedido"
                    onClick={() => onConvert(item)}
                  >
                    <ClipboardPlus className="h-4 w-4" />
                  </Button>
                ) : null}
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
                    {canManage ? (
                      <DropdownMenuItem onClick={() => onEdit(item)}>
                        Editar
                      </DropdownMenuItem>
                    ) : null}
                    {canConvertItem ? (
                      <DropdownMenuItem onClick={() => onConvert(item)}>
                        Convertir a pedido
                      </DropdownMenuItem>
                    ) : null}
                    {canDelete ? (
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
          )
        })}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {canManage ? (
        <PageToolbar className="rounded-control border px-2 py-2" actions={<Button onClick={onCreate}>Nueva solicitud</Button>} />
      ) : null}
      <div className="max-w-full overflow-x-auto rounded-surface border bg-card">
        <table className="w-full min-w-[920px] text-sm [&_tbody_tr]:h-10 [&_td]:py-0 [&_th]:py-0 [&_thead_tr]:h-9">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Solicitud</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">OT</th>
              <th className="px-3 py-2">Vehículo</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const canConvertItem =
                canConvert &&
                item.status !== 'RECEIVED' &&
                item.status !== 'CANCELLED' &&
                item.lines.some((line) => Number(line.quantity) > Number(line.orderedQuantity))

              return (
              <tr
                key={item.id}
                className="cursor-pointer border-t hover:bg-muted/20"
                onClick={() => onViewDetail(item)}
              >
                <td className="px-3 py-2 font-medium">{item.internalNumber}</td>
                <td className="px-3 py-2">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${purchaseRequestStatusClassName(item.status)}`}>
                    {formatPurchaseRequestStatus(item.status)}
                  </span>
                </td>
                <td className="px-3 py-2">
                  {formatWorkOrderDisplay(item.workOrder)}
                </td>
                <td className="px-3 py-2">
                  {formatVehicleDisplay(item.vehicle)}
                </td>
                <td className="px-3 py-2">{formatDateOnly(item.createdAt)}</td>
                <td
                  className="px-3 py-2 text-right"
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="flex items-center justify-end gap-1">
                    {canConvertItem ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Convertir a pedido"
                        onClick={(event) => {
                          event.stopPropagation()
                          onConvert(item)
                        }}
                      >
                        <ClipboardPlus className="h-4 w-4" />
                      </Button>
                    ) : null}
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
                        {canManage ? (
                          <DropdownMenuItem onClick={() => onEdit(item)}>
                            Editar
                          </DropdownMenuItem>
                        ) : null}
                        {canConvertItem ? (
                          <DropdownMenuItem onClick={() => onConvert(item)}>
                            Convertir a pedido
                          </DropdownMenuItem>
                        ) : null}
                        {canDelete ? (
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
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
