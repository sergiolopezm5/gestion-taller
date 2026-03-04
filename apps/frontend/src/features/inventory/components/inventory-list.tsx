import { Button } from '@/components/ui/button'
import type { InventoryItem } from '@/features/inventory/model/types'
import { formatCurrency, formatDecimal } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/states'

export function InventoryList({
  items,
  canWrite,
  onAdjust,
  onEditMaterial,
}: {
  items: InventoryItem[]
  canWrite: boolean
  onAdjust: (item: InventoryItem) => void
  onEditMaterial: (item: InventoryItem) => void
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="No hay materiales en inventario"
        subtitle="Crea un material para comenzar a gestionar stock real."
      />
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[1260px] text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2">SKU</th>
            <th className="px-3 py-2">EAN / Ref</th>
            <th className="px-3 py-2">Material</th>
            <th className="px-3 py-2">Marca</th>
            <th className="px-3 py-2">Categoria</th>
            <th className="px-3 py-2">Tipo</th>
            <th className="px-3 py-2">Stock</th>
            <th className="px-3 py-2">Last / Avg</th>
            <th className="px-3 py-2">Minimo</th>
            <th className="px-3 py-2">Estado</th>
            <th className="px-3 py-2 text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="border-t">
              <td className="px-3 py-2 font-medium">{item.material.sku || 'Auto'}</td>
              <td className="px-3 py-2">
                {[item.material.ean, item.material.manufacturerRef].filter(Boolean).join(' · ') || '-'}
              </td>
              <td className="px-3 py-2">{item.material.name}</td>
              <td className="px-3 py-2">{item.material.brand}</td>
              <td className="px-3 py-2">
                {[item.material.categoryId ? 'Categoria' : '', item.material.subcategoryId ? 'Subcat.' : '']
                  .filter(Boolean)
                  .join(' / ') || '-'}
              </td>
              <td className="px-3 py-2">{item.material.type ?? 'STANDARD'}</td>
              <td className="px-3 py-2 font-medium">{formatDecimal(item.onHand ?? item.quantity, 3)}</td>
              <td className="px-3 py-2">
                <div>{formatCurrency(item.lastCost)}</div>
                <div className="text-xs text-muted-foreground">{formatCurrency(item.averageCost)}</div>
              </td>
              <td className="px-3 py-2">
                <span className={item.effectiveMinStock && (item.onHand ?? item.quantity) <= item.effectiveMinStock ? 'text-amber-700' : ''}>
                  {formatDecimal(item.effectiveMinStock, 3)}
                </span>
              </td>
              <td className="px-3 py-2">
                <div className="flex flex-wrap gap-2">
                  <span
                    className={
                      item.material.isActive
                        ? 'inline-flex rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700'
                        : 'inline-flex rounded-full bg-slate-200 px-2 py-1 text-xs font-medium text-slate-700'
                    }
                  >
                    {item.material.isActive ? 'Activo' : 'Inactivo'}
                  </span>
                  {item.effectiveMinStock && (item.onHand ?? item.quantity) <= item.effectiveMinStock ? (
                    <span className="inline-flex rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800">
                      Bajo stock
                    </span>
                  ) : null}
                </div>
              </td>
              <td className="px-3 py-2">
                {canWrite ? (
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" onClick={() => onEditMaterial(item)}>
                      Editar
                    </Button>
                    <Button size="sm" onClick={() => onAdjust(item)}>
                      Ajustar stock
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
