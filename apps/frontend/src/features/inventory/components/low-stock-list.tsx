import { Button } from '@/components/ui/button'
import type { InventoryItem } from '@/features/inventory/model/types'
import { formatDecimal } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

export function LowStockList({
  items,
  canWrite,
  onEditMaterial,
  onManageSuppliers,
  onStartPurchase,
}: {
  items: InventoryItem[]
  canWrite: boolean
  onEditMaterial: (item: InventoryItem) => void
  onManageSuppliers: (item: InventoryItem) => void
  onStartPurchase: (item: InventoryItem) => void
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin alertas de stock"
        subtitle="No hay productos por debajo del minimo efectivo."
      />
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full min-w-[860px] text-sm">
        <thead className="bg-muted/40 text-left">
          <tr>
            <th className="px-3 py-2">Producto</th>
            <th className="px-3 py-2">SKU</th>
            <th className="px-3 py-2">Stock actual</th>
            <th className="px-3 py-2">Minimo</th>
            <th className="px-3 py-2">Proveedor preferido</th>
            <th className="px-3 py-2 text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="border-t">
              <td className="px-3 py-2 font-medium">{item.material.name}</td>
              <td className="px-3 py-2">{item.material.sku || '-'}</td>
              <td className="px-3 py-2 text-amber-700">{formatDecimal(item.onHand ?? item.quantity, 3)}</td>
              <td className="px-3 py-2">{formatDecimal(item.effectiveMinStock, 3)}</td>
              <td className="px-3 py-2">{item.preferredSupplier?.supplierName ?? '-'}</td>
              <td className="px-3 py-2">
                {canWrite ? (
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" onClick={() => onEditMaterial(item)}>
                      Editar
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => onManageSuppliers(item)}>
                      Proveedores
                    </Button>
                    <Button size="sm" onClick={() => onStartPurchase(item)}>
                      Reponer
                    </Button>
                  </div>
                ) : (
                  <div className="text-right text-xs text-muted-foreground">Solo lectura</div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
