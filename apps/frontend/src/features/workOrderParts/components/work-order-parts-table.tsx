import type { ReactNode } from 'react'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'
import { Package, Pencil, X } from 'lucide-react'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { formatCurrency, formatDecimal } from '@/shared/lib/format'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { calculateGrossFromNet } from '@/features/workOrders/lib/work-order-pricing'
import type { PricingTotalsBreakdown } from '@/features/workOrders/lib/work-order-pricing'
import {
  DesktopPricingTotals,
  MobilePricingTotals,
} from '@/features/workOrders/components/work-order-pricing-summary'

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

export function WorkOrderPartsTable({
  parts,
  deletingPartId,
  onSelect,
  onDelete,
  taxPercent = 0,
  totals,
}: {
  parts: WorkOrderPart[]
  deletingPartId?: string | null
  onSelect: (part: WorkOrderPart) => void
  onDelete: (part: WorkOrderPart) => void
  taxPercent?: string | number | null
  totals: PricingTotalsBreakdown
}) {
  const isMobile = useIsMobile()
  const readOnly = useWorkOrderReadOnly()

  if (isMobile) {
    return (
      <div className="overflow-hidden rounded-xl border bg-white divide-y">
        {parts.map((part) => {
          return (
            <Row
              key={part.id}
              readOnly={readOnly}
              onSelect={() => onSelect(part)}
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
            </Row>
          )
        })}
        <MobilePricingTotals totals={totals} label="Total OT" />
      </div>
    )
  }

  return (
    <div className="rounded-xl border bg-white">
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-sm">
          <colgroup>
            <col style={{ width: '40px', minWidth: '40px' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: '32%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '76px', minWidth: '76px' }} />
          </colgroup>
          <thead className="bg-muted/30 text-left">
            <tr>
              <th className="w-10 py-2 pl-4 pr-2 text-center text-primary">
                <Package className="inline-block h-4 w-4" />
              </th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Referencia</th>
              <th className="px-2 py-2 font-semibold whitespace-nowrap">Material</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Cantidad</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Precio</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Dto. %</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Impuesto</th>
              <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Total</th>
              <th className="w-[76px] px-2 py-2" />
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
                    if (readOnly) return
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
                  <td className="px-2 py-1.5 text-right tabular-nums">{String(part.quantity)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatCurrency(part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot)}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {part.saleDiscountPercent != null ? `${part.saleDiscountPercent}%` : '-'}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatDecimal(taxPercent)} %
                  </td>
                  <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                    {formatCurrency(calculateGrossFromNet(part.subtotalSnapshot, taxPercent))}
                  </td>
                  <td className="w-[76px] whitespace-nowrap py-1.5 pl-0 pr-2 text-right">
                    {readOnly ? null : (<>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        onSelect(part)
                      }}
                      className="mr-2 text-muted-foreground transition hover:text-primary"
                      aria-label="Editar material"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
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
                    </>)}
                  </td>
                </tr>
              )
            })}
            <tr className="border-t bg-muted/20">
              <td colSpan={9} className="px-2 py-2">
                <DesktopPricingTotals totals={totals} label="Total OT" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
