import { Package, X } from 'lucide-react'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { formatCurrency } from '@/shared/lib/format'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'

export function WorkOrderPartsTable({
  parts,
  deletingPartId,
  onSelect,
  onDelete,
}: {
  parts: WorkOrderPart[]
  deletingPartId?: string | null
  onSelect: (part: WorkOrderPart) => void
  onDelete: (part: WorkOrderPart) => void
}) {
  const isMobile = useIsMobile()

  if (isMobile) {
    return (
      <div className="space-y-2">
        {parts.map((part) => {
          const deleting = deletingPartId === part.id
          return (
            <div
              key={part.id}
              className="relative rounded-lg border bg-card p-3 active:bg-muted/30"
              onClick={() => onSelect(part)}
            >
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onDelete(part) }}
                disabled={deleting}
                className="absolute right-2 top-2 p-1 text-muted-foreground hover:text-destructive"
                aria-label="Eliminar material"
              >
                <X className="h-4 w-4" />
              </button>
              <p className="pr-6 text-sm font-medium">{part.nameSnapshot}</p>
              <p className="text-xs text-muted-foreground">{part.referenceSnapshot ?? 'Sin referencia'}</p>
              <div className="mt-2 flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{part.quantity} × {formatCurrency(part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot)}</span>
                <span className="font-medium">{formatCurrency(part.subtotalSnapshot)}</span>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="rounded-xl border bg-white">
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-sm">
          <colgroup>
            <col style={{ width: '40px', minWidth: '40px' }} />
            <col style={{ width: '18%' }} />
            <col style={{ width: '28%' }} />
            <col className="hidden xl:table-column" style={{ width: '14%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col className="hidden lg:table-column" style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '44px', minWidth: '44px' }} />
          </colgroup>
          <thead className="bg-muted/30 text-left">
            <tr>
              <th className="w-10 py-2 pl-4 pr-2 text-center text-primary">
                <Package className="inline-block h-4 w-4" />
              </th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Referencia</th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Material</th>
              <th className="hidden px-2 py-2 font-semibold whitespace-nowrap xl:table-cell">Alcance</th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Cantidad</th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Precio</th>
              <th className="hidden px-2 py-2 font-semibold whitespace-nowrap lg:table-cell">Descuento</th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Subtotal</th>
              <th className="w-11 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {parts.map((part) => {
              const deleting = deletingPartId === part.id
              return (
                <tr
                  key={part.id}
                  className="group border-t transition-colors hover:bg-muted/20"
                  onClick={(event) => {
                    const target = event.target as HTMLElement
                    if (target.closest('button,[data-stop-row-click="true"]')) return
                    onSelect(part)
                  }}
                >
                  <td className="w-10 py-1.5 pl-4 pr-2" />
                  <td className="max-w-0 truncate px-2 py-1.5 text-muted-foreground">
                    {part.referenceSnapshot ?? '-'}
                  </td>
                  <td className="max-w-0 px-2 py-1.5">
                    <p className="truncate font-medium text-foreground">{part.nameSnapshot}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {part.service?.name ? `Servicio: ${part.service.name}` : 'Material extra de OT'}
                      {part.labor?.name ? ` · Labor: ${part.labor.name}` : ''}
                    </p>
                  </td>
                  <td className="hidden px-2 py-1.5 xl:table-cell">
                    <span
                      className={
                        part.service?.name
                          ? 'inline-flex rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground'
                          : 'inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700'
                      }
                    >
                      {part.service?.name ? part.service.name : 'Extra'}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{String(part.quantity)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatCurrency(part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot)}
                  </td>
                  <td className="hidden px-2 py-1.5 text-right tabular-nums lg:table-cell">
                    {formatCurrency(part.saleDiscountAmount ?? part.discountAmount)}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums font-medium">
                    {formatCurrency(part.subtotalSnapshot)}
                  </td>
                  <td className="w-11 py-1.5 pl-0 pr-2 text-right">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        onDelete(part)
                      }}
                      disabled={deleting}
                      className="text-lg leading-none text-muted-foreground hover:text-destructive"
                      aria-label="Eliminar material"
                    >
                      <X className="h-4 w-4" />
                    </button>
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
