import { Button } from '@/components/ui/button'
import type { PurchaseOrder } from '@/features/purchaseOrders/model/types'
import { formatDate } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

export function PurchaseOrdersList({
  items,
  canWrite,
  onCreate,
  onEdit,
}: {
  items: PurchaseOrder[]
  canWrite: boolean
  onCreate: () => void
  onEdit: (item: PurchaseOrder) => void
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin pedidos de compra"
        subtitle="Crea el primer pedido para agrupar materiales a proveedor."
        action={canWrite ? <Button onClick={onCreate}>Nuevo pedido</Button> : undefined}
      />
    )
  }

  return (
    <div className="space-y-4">
      {canWrite ? <Button onClick={onCreate}>Nuevo pedido</Button> : null}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[780px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">PO</th>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2">Lineas</th>
              <th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t">
                <td className="px-3 py-2 font-medium">{item.poNumber}</td>
                <td className="px-3 py-2">{item.supplier?.name ?? item.supplierId}</td>
                <td className="px-3 py-2">{item.status}</td>
                <td className="px-3 py-2">{formatDate(item.orderedAt)}</td>
                <td className="px-3 py-2">{item.lines.length}</td>
                <td className="px-3 py-2 text-right">
                  {canWrite ? (
                    <Button size="sm" variant="outline" onClick={() => onEdit(item)}>
                      Editar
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
