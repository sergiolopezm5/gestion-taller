import { useMemo, useState } from 'react'
import {
  calculatePricingTotals,
  laborPricingLine,
  partPricingLine,
  type PricingTotalsBreakdown,
} from '@/features/workOrders/lib/work-order-pricing'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import type { WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { formatCurrency } from '@/shared/lib/format'
import { AdaptiveDrawer } from '@/shared/ui/adaptive-drawer'

function PricingBreakdown({ totals }: { totals: PricingTotalsBreakdown }) {
  const rows = [
    { label: 'Total', value: totals.total, emphasized: true },
    { label: 'Subtotal', value: totals.subtotal },
    { label: 'Descuentos', value: totals.discount > 0 ? -totals.discount : 0 },
    { label: 'Subtotal sin descuento', value: totals.subtotalBeforeDiscount },
    { label: 'IVA', value: totals.tax },
  ]

  return (
    <div className="divide-y rounded-xl border bg-card">
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex items-center justify-between gap-4 px-4 py-4"
        >
          <span className={row.emphasized ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
            {row.label}
          </span>
          <span className={row.emphasized ? 'font-semibold tabular-nums' : 'tabular-nums'}>
            {formatCurrency(row.value)}
          </span>
        </div>
      ))}
    </div>
  )
}

export function DesktopPricingTotals({
  totals,
  label = 'Totales',
}: {
  totals: PricingTotalsBreakdown
  label?: string
}) {
  return (
    <div className="flex items-center justify-end gap-6 px-2 py-1 text-sm">
      <span className="mr-auto font-semibold text-foreground">{label}</span>
      <span className="text-right tabular-nums text-muted-foreground">
        <span className="mr-2">Subtotal</span>
        <strong className="font-semibold text-foreground">{formatCurrency(totals.subtotal)}</strong>
      </span>
      <span className="text-right tabular-nums text-muted-foreground">
        <span className="mr-2">Total</span>
        <strong className="font-semibold text-foreground">{formatCurrency(totals.total)}</strong>
      </span>
    </div>
  )
}

export function MobilePricingTotals({
  totals,
  label = 'Total',
}: {
  totals: PricingTotalsBreakdown
  label?: string
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        className="flex min-h-12 w-full items-center justify-between gap-4 bg-muted/20 px-4 py-3 text-left active:bg-muted/40"
        onClick={() => setOpen(true)}
        aria-label="Ver desglose de importes"
      >
        <span className="font-semibold text-foreground">{label}</span>
        <span className="font-semibold tabular-nums text-foreground">
          {formatCurrency(totals.total)}
        </span>
      </button>
      <AdaptiveDrawer
        open={open}
        onOpenChange={setOpen}
        title="Resumen de importes"
        isDirty={false}
        initialSnap="compact"
      >
        <PricingBreakdown totals={totals} />
      </AdaptiveDrawer>
    </>
  )
}

/**
 * Barra de totales de la OT (neto, IVA y total) sobre todas sus líneas de M.O. y material.
 * Va como línea de la barra superior de la pestaña Trabajo (sin sticky).
 * En móvil es una línea con el total y el desglose al pulsarla.
 */
export function WorkOrderTotalsBar({
  labors,
  parts,
  taxPercent,
}: {
  labors: WorkOrderServiceLabor[]
  parts: WorkOrderPart[]
  taxPercent: string | number | null
}) {
  const isMobile = useIsMobile()
  const totals = useMemo(
    () => calculatePricingTotals([...labors.map(laborPricingLine), ...parts.map(partPricingLine)], taxPercent),
    [labors, parts, taxPercent],
  )

  return (
    <div className="overflow-hidden rounded-control">
      {isMobile ? (
        <MobilePricingTotals totals={totals} label="Total OT" />
      ) : (
        <dl className="flex items-center justify-end gap-6 px-4 text-sm tabular-nums">
          <dt className="mr-auto font-semibold text-foreground">Total OT</dt>
          <div className="flex items-baseline gap-2">
            <dt className="text-muted-foreground">Neto</dt>
            <dd className="font-semibold text-foreground">{formatCurrency(totals.subtotal)}</dd>
          </div>
          <div className="flex items-baseline gap-2">
            <dt className="text-muted-foreground">IVA</dt>
            <dd className="font-semibold text-foreground">{formatCurrency(totals.tax)}</dd>
          </div>
          <div className="flex items-baseline gap-2">
            <dt className="text-muted-foreground">Total</dt>
            <dd className="text-base font-semibold text-foreground">{formatCurrency(totals.total)}</dd>
          </div>
        </dl>
      )}
    </div>
  )
}
