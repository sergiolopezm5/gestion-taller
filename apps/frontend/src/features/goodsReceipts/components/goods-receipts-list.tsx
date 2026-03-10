import { MoreVertical } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { formatCurrency, formatDateOnly } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

export function GoodsReceiptsList({
  items,
  canWrite,
  onCreate,
  onEdit,
  onViewDetail,
  onDelete,
}: {
  items: GoodsReceipt[]
  canWrite: boolean
  onCreate: () => void
  onEdit: (item: GoodsReceipt) => void
  onViewDetail: (item: GoodsReceipt) => void
  onDelete: (item: GoodsReceipt) => void
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin albaranes de proveedor"
        subtitle="Registra un albarán de proveedor para incrementar stock real."
        action={canWrite ? <Button onClick={onCreate}>Nuevo albarán</Button> : undefined}
      />
    )
  }

  return (
    <div className="space-y-4">
      {canWrite ? <Button onClick={onCreate}>Nuevo albarán</Button> : null}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Interno</th>
              <th className="px-3 py-2">Albarán proveedor</th>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">PO</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2">Importe total</th>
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
                <td className="px-3 py-2">{item.supplierDeliveryNoteNumber ?? '-'}</td>
                <td className="px-3 py-2">{item.supplier?.name ?? item.supplierId}</td>
                <td className="px-3 py-2">
                  {item.purchaseOrder?.id ? (
                    <Link
                      to={`/suppliers/purchase-orders/${item.purchaseOrder.id}`}
                      className="text-primary hover:underline"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {item.purchaseOrder.internalNumber}
                    </Link>
                  ) : item.purchaseOrderId ? (
                    <Link
                      to={`/suppliers/purchase-orders/${item.purchaseOrderId}`}
                      className="text-primary hover:underline"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {item.purchaseOrderId}
                    </Link>
                  ) : (
                    '-'
                  )}
                </td>
                <td className="px-3 py-2">{formatDateOnly(item.receivedAt)}</td>
                <td className="px-3 py-2">
                  {formatCurrency(
                    item.lines.reduce((acc, line) => {
                      const totalNet = Number(line.totalNet ?? 0)
                      const taxPercent = Number(line.supplierTaxPercent ?? 0)
                      return acc + totalNet * (1 + taxPercent / 100)
                    }, 0),
                  )}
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
