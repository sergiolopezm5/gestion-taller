import { Wrench, X } from 'lucide-react'
import type { WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import { formatCurrency, formatMinutes } from '@/shared/lib/format'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { calculateGrossFromNet } from '@/features/workOrders/lib/work-order-pricing'
import { cn } from '@/lib/utils'

function minutesLabel(labor: WorkOrderServiceLabor) {
  if (labor.billedMinutes != null) return formatMinutes(labor.billedMinutes)
  if (labor.estimatedMinutes != null) return `Est. ${formatMinutes(labor.estimatedMinutes)}`
  return '-'
}

export function WorkOrderLaborsTable({
  labors,
  deletingLaborId,
  onSelect,
  onDelete,
  embedded,
  taxPercent = 0,
}: {
  labors: WorkOrderServiceLabor[]
  deletingLaborId?: string | null
  onSelect: (labor: WorkOrderServiceLabor) => void
  onDelete: (labor: WorkOrderServiceLabor) => void
  embedded?: boolean
  taxPercent?: string | number | null
}) {
  const isMobile = useIsMobile()

  if (isMobile) {
    return (
      <div className="overflow-hidden rounded-xl border bg-white divide-y">
        {labors.map((labor) => {
          return (
            <button
              type="button"
              key={labor.id}
              className="w-full px-3 py-3 text-left active:bg-muted/30"
              onClick={() => onSelect(labor)}
            >
              <p className="text-sm font-medium">{labor.name}</p>
              <p className="text-xs text-muted-foreground">
                {labor.description?.trim() || labor.tags.join(' · ') || 'Sin detalle'}
              </p>
              <div className="mt-2 flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{minutesLabel(labor)} · {formatCurrency(labor.rateSnapshot)}/hr</span>
                <span className="text-right">
                  {labor.discountPercent ? <span className="block text-xs text-muted-foreground">Dto. {labor.discountPercent}%</span> : null}
                  <span className="block font-medium">{formatCurrency(labor.subtotalSnapshot)} neto</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatCurrency(calculateGrossFromNet(labor.subtotalSnapshot, taxPercent))} IVA inc.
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
    <div className={cn(!embedded && 'rounded-xl border bg-white')}>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-sm">
          <colgroup>
            <col style={{ width: '40px', minWidth: '40px' }} />
            <col style={{ width: '30%' }} />
            <col className="hidden xl:table-column" style={{ width: '14%' }} />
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
                <Wrench className="inline-block h-4 w-4" />
              </th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">M.O.</th>
              <th className="hidden px-2 py-2 font-semibold whitespace-nowrap xl:table-cell">Alcance</th>
              <th className="hidden px-2 py-2 font-semibold whitespace-nowrap xl:table-cell">Estado</th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Fact./Est.</th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Rate/hr</th>
              <th className="hidden px-2 py-2 font-semibold whitespace-nowrap lg:table-cell">Dto. %</th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Total</th>
              <th className="w-11 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {labors.map((labor) => {
              const deleting = deletingLaborId === labor.id
              return (
                <tr
                  key={labor.id}
                  className="group border-t transition-colors hover:bg-muted/20"
                  onClick={(event) => {
                    const target = event.target as HTMLElement
                    if (target.closest('button,[data-stop-row-click="true"]')) return
                    onSelect(labor)
                  }}
                >
                  <td className="w-10 py-1.5 pl-4 pr-2" />
                  <td className="max-w-0 px-2 py-1.5">
                    <p className="truncate font-medium text-foreground">{labor.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {labor.description?.trim() || labor.tags.join(' · ') || 'Sin detalle'}
                    </p>
                  </td>
                  <td className="hidden px-2 py-1.5 xl:table-cell">
                    <span
                      className={
                        labor.service
                          ? 'inline-flex rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground'
                          : 'inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700'
                      }
                    >
                      {labor.service?.name ? labor.service.name : 'Extra'}
                    </span>
                  </td>
                  <td className="hidden px-2 py-1.5 xl:table-cell">
                    <span className="inline-flex rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                      {labor.status}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{minutesLabel(labor)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatCurrency(labor.rateSnapshot)}
                  </td>
                  <td className="hidden px-2 py-1.5 text-right tabular-nums lg:table-cell">
                    {labor.discountPercent != null ? `${labor.discountPercent}%` : '-'}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    <span className="block font-medium">{formatCurrency(labor.subtotalSnapshot)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatCurrency(calculateGrossFromNet(labor.subtotalSnapshot, taxPercent))} IVA inc.
                    </span>
                  </td>
                  <td className="w-11 py-1.5 pl-0 pr-2 text-right">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        onDelete(labor)
                      }}
                      disabled={deleting}
                      className="text-lg leading-none text-muted-foreground hover:text-destructive"
                      aria-label="Eliminar labor"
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
