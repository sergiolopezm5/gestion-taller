import type { ReactNode } from 'react'
import { calculateGrossFromNet } from '@/features/workOrders/lib/work-order-pricing'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import type { WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import { formatCurrency, formatDecimal } from '@/shared/lib/format'
import { formatDurationShort } from '@/shared/lib/date-time'
import { formatTaxPercent } from '@/features/workOrderServices/lib/line-completeness'

function textCell(key: string, children: ReactNode, align: 'left' | 'right' = 'left') {
  return (
    <span
      key={key}
      className={
        align === 'right'
          ? 'block break-words px-2 text-right text-sm tabular-nums text-foreground'
          : 'block whitespace-normal break-words px-2 py-1 text-sm leading-tight text-foreground'
      }
    >
      {children}
    </span>
  )
}

function money(value: string | number | null | undefined) {
  return value == null || value === '' ? '—' : formatCurrency(value)
}

function percent(value: string | number | null | undefined) {
  return value == null || value === '' ? '—' : `${formatDecimal(value)} %`
}

/** Celdas de M.O. como texto (OT facturada): mismas columnas que la fila editable. */
export function laborReadOnlyCells(labor: WorkOrderServiceLabor, taxPercent: string | number | null | undefined) {
  const minutes = labor.billedMinutes == null ? null : Number(labor.billedMinutes)
  return [
    textCell('name', labor.name),
    textCell('hours', minutes == null || !Number.isFinite(minutes) ? '—' : formatDurationShort(minutes)),
    textCell('rate', labor.rateSnapshot == null || labor.rateSnapshot === '' ? '—' : `${formatCurrency(labor.rateSnapshot)}/h`, 'right'),
    textCell('discount', percent(labor.discountPercent), 'right'),
    textCell('tax', formatTaxPercent(taxPercent), 'right'),
    textCell('total', formatCurrency(calculateGrossFromNet(labor.subtotalSnapshot, taxPercent)), 'right'),
  ]
}

/** Celdas de material como texto (OT facturada). */
export function partReadOnlyCells(
  part: WorkOrderPart,
  unitPrice: string | number | null | undefined,
  discountPercent: string | number | null | undefined,
  taxPercent: string | number | null | undefined,
) {
  return [
    textCell('ref', part.referenceSnapshot || '—'),
    textCell('name', part.nameSnapshot),
    textCell('qty', formatDecimal(part.quantity), 'right'),
    textCell('price', money(unitPrice), 'right'),
    textCell('discount', percent(discountPercent ?? 0), 'right'),
    textCell('tax', formatTaxPercent(taxPercent), 'right'),
    textCell('total', formatCurrency(calculateGrossFromNet(part.subtotalSnapshot, taxPercent)), 'right'),
  ]
}
