import type { ReactNode } from 'react'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'
import { Pencil, Wrench, X } from 'lucide-react'
import type { WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import { formatCurrency, formatDecimal, formatMinutes } from '@/shared/lib/format'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { calculateGrossFromNet } from '@/features/workOrders/lib/work-order-pricing'
import { cn } from '@/lib/utils'
import type { PricingTotalsBreakdown } from '@/features/workOrders/lib/work-order-pricing'
import {
  DesktopPricingTotals,
  MobilePricingTotals,
} from '@/features/workOrders/components/work-order-pricing-summary'

function minutesLabel(labor: WorkOrderServiceLabor) {
  if (labor.billedMinutes != null) return formatMinutes(labor.billedMinutes)
  if (labor.estimatedMinutes != null) return `Est. ${formatMinutes(labor.estimatedMinutes)}`
  return '-'
}

function Row({
  readOnly,
  onSelect,
  children,
}: {
  readOnly: boolean
  onSelect: () => void
  children: ReactNode
}) {
  if (readOnly) return <div className="w-full px-3 py-3 text-left">{children}</div>
  return (
    <button type="button" className="w-full px-3 py-3 text-left active:bg-muted/30" onClick={onSelect}>
      {children}
    </button>
  )
}

export function WorkOrderLaborsTable({
  labors,
  deletingLaborId,
  onSelect,
  onDelete,
  embedded,
  taxPercent = 0,
  totals,
}: {
  labors: WorkOrderServiceLabor[]
  deletingLaborId?: string | null
  onSelect: (labor: WorkOrderServiceLabor) => void
  onDelete: (labor: WorkOrderServiceLabor) => void
  embedded?: boolean
  taxPercent?: string | number | null
  totals: PricingTotalsBreakdown
}) {
  const isMobile = useIsMobile()
  const readOnly = useWorkOrderReadOnly()

  if (isMobile) {
    return (
      <div className="overflow-hidden rounded-xl border bg-white divide-y">
        {labors.map((labor) => {
          return (
            <Row
              key={labor.id}
              readOnly={readOnly}
              onSelect={() => onSelect(labor)}
            >
              <p className="text-sm font-medium">{labor.name}</p>
              <p className="text-xs text-muted-foreground">
                {labor.description?.trim() || labor.tags.join(' · ') || 'Sin detalle'}
              </p>
              <p className="mt-0.5 text-xs font-medium text-primary">
                {labor.service?.name ?? 'Extra OT'}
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
            </Row>
          )
        })}
        <MobilePricingTotals totals={totals} label="Total OT" />
      </div>
    )
  }

  return (
    <div className={cn(!embedded && 'rounded-xl border bg-white')}>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-sm">
          <colgroup>
            <col style={{ width: '40px', minWidth: '40px' }} />
            <col style={{ width: '38%' }} />
            <col style={{ width: '18%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '76px', minWidth: '76px' }} />
          </colgroup>
          <thead className="bg-muted/30 text-left">
            <tr>
              <th className="w-10 py-2 pl-4 pr-2 text-center text-primary">
                <Wrench className="inline-block h-4 w-4" />
              </th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">M.O.</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Tiempo</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Precio</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Dto. %</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Impuesto</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Total</th>
              <th className="w-[76px] px-2 py-2" />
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
                    if (readOnly) return
                    const target = event.target as HTMLElement
                    if (target.closest('button,[data-stop-row-click="true"]')) return
                    onSelect(labor)
                  }}
                >
                  <td className="w-10 py-1.5 pl-4 pr-2" />
                  <td className="max-w-0 px-2 py-1.5">
                    <p className="truncate font-medium text-foreground">{labor.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {labor.service?.name ?? 'Extra OT'}
                      {labor.description?.trim() || labor.tags.length > 0
                        ? ` · ${labor.description?.trim() || labor.tags.join(' · ')}`
                        : ''}
                    </p>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{minutesLabel(labor)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatCurrency(labor.rateSnapshot)}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {labor.discountPercent != null ? `${labor.discountPercent}%` : '-'}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatDecimal(taxPercent)} %
                  </td>
                  <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                    {formatCurrency(calculateGrossFromNet(labor.subtotalSnapshot, taxPercent))}
                  </td>
                  <td className="w-[76px] whitespace-nowrap py-1.5 pl-0 pr-2 text-right">
                    {readOnly ? null : (<>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        onSelect(labor)
                      }}
                      className="mr-2 text-muted-foreground transition hover:text-primary"
                      aria-label="Editar labor"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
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
                    </>)}
                  </td>
                </tr>
              )
            })}
            <tr className="border-t bg-muted/20">
              <td colSpan={8} className="px-2 py-2">
                <DesktopPricingTotals totals={totals} label="Total OT" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
