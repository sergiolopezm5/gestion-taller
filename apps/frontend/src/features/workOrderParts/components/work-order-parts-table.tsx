import { Package, X } from 'lucide-react'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { formatCurrency } from '@/shared/lib/format'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { calculateGrossFromNet } from '@/features/workOrders/lib/work-order-pricing'

export function WorkOrderPartsTable({
  parts,
  deletingPartId,
  onSelect,
  onDelete,
  taxPercent = 0,
}: {
  parts: WorkOrderPart[]
  deletingPartId?: string | null
  onSelect: (part: WorkOrderPart) => void
  onDelete: (part: WorkOrderPart) => void
  taxPercent?: string | number | null
}) {
  const isMobile = useIsMobile()

  if (isMobile) {
    return (
      <div className="overflow-hidden rounded-xl border bg-white divide-y">
        {parts.map((part) => {
          return (
            <button
              type="button"
              key={part.id}
              className="w-full px-3 py-3 text-left active:bg-muted/30"
              onClick={() => onSelect(part)}
            >
              <p className="text-sm font-medium">{part.nameSnapshot}</p>
              <p className="text-xs text-muted-foreground">{part.referenceSnapshot ?? 'Sin referencia'}</p>
              <div className="mt-2 flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{part.quantity} × {formatCurrency(part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot)}</span>
                <span className="text-right">
                  {part.saleDiscountPercent ? <span className="block text-xs text-muted-foreground">Dto. {part.saleDiscountPercent}%</span> : null}
                  <span className="block font-medium">{formatCurrency(part.subtotalSnapshot)} neto</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatCurrency(calculateGrossFromNet(part.subtotalSnapshot, taxPercent))} IVA inc.
                  </span>
                </span>
              </div>
            </button>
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
              <th className="hidden px-2 py-2 font-semibold whitespace-nowrap lg:table-cell">Dto. %</th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Total</th>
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
                    {part.saleDiscountPercent != null ? `${part.saleDiscountPercent}%` : '-'}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    <span className="block font-medium">{formatCurrency(part.subtotalSnapshot)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatCurrency(calculateGrossFromNet(part.subtotalSnapshot, taxPercent))} IVA inc.
                    </span>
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
