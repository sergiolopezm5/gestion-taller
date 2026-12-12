export function toFiniteNumber(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return 0
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) ? numeric : 0
}

export function calculateLaborNetSubtotal({
  billedMinutes,
  hourlyRate,
  discountPercent,
}: {
  billedMinutes: string | number | null | undefined
  hourlyRate: string | number | null | undefined
  discountPercent: string | number | null | undefined
}) {
  const base = (toFiniteNumber(billedMinutes) / 60) * toFiniteNumber(hourlyRate)
  return Math.max(0, base * (1 - toFiniteNumber(discountPercent) / 100))
}

export function calculateDiscountAmountFromPercent(
  base: string | number | null | undefined,
  discountPercent: string | number | null | undefined,
) {
  return toFiniteNumber(base) * (toFiniteNumber(discountPercent) / 100)
}

export function calculatePartNetSubtotal({
  quantity,
  unitPrice,
  discountPercent,
}: {
  quantity: string | number | null | undefined
  unitPrice: string | number | null | undefined
  discountPercent: string | number | null | undefined
}) {
  const base = toFiniteNumber(quantity) * toFiniteNumber(unitPrice)
  return Math.max(0, base * (1 - toFiniteNumber(discountPercent) / 100))
}

export function calculateGrossFromNet(
  net: string | number | null | undefined,
  taxPercent: string | number | null | undefined,
) {
  return toFiniteNumber(net) * (1 + toFiniteNumber(taxPercent) / 100)
}

export type PricingTotalsBreakdown = {
  subtotalBeforeDiscount: number
  discount: number
  subtotal: number
  tax: number
  total: number
}

export type PricingLineSnapshot = {
  subtotal: string | number | null | undefined
  discount?: string | number | null | undefined
}

export function calculatePricingTotals(
  lines: PricingLineSnapshot[],
  taxPercent: string | number | null | undefined,
): PricingTotalsBreakdown {
  const subtotal = lines.reduce(
    (sum, line) => sum + Math.max(0, toFiniteNumber(line.subtotal)),
    0,
  )
  const discount = lines.reduce(
    (sum, line) => sum + Math.max(0, toFiniteNumber(line.discount)),
    0,
  )
  const tax = subtotal * (Math.max(0, toFiniteNumber(taxPercent)) / 100)

  return {
    subtotalBeforeDiscount: subtotal + discount,
    discount,
    subtotal,
    tax,
    total: subtotal + tax,
  }
}

type Money = string | number | null | undefined

/** Línea de totales de una M.O. guardada (neto y descuento). */
export function laborPricingLine(labor: {
  billedMinutes: Money
  rateSnapshot: Money
  discountPercent: Money
  discountAmount?: Money
  subtotalSnapshot: Money
}): PricingLineSnapshot {
  const base = (toFiniteNumber(labor.billedMinutes) / 60) * toFiniteNumber(labor.rateSnapshot)
  return {
    subtotal: labor.subtotalSnapshot,
    discount: labor.discountAmount ?? calculateDiscountAmountFromPercent(base, labor.discountPercent),
  }
}

/** Línea de totales de un material guardado (neto y descuento). */
export function partPricingLine(part: {
  quantity: Money
  unitPriceSnapshot: Money
  saleUnitPriceSnapshot?: Money
  saleDiscountAmount?: Money
  discountAmount?: Money
  subtotalSnapshot: Money
}): PricingLineSnapshot {
  const base =
    toFiniteNumber(part.quantity) * toFiniteNumber(part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot)
  return {
    subtotal: part.subtotalSnapshot,
    discount:
      part.saleDiscountAmount ?? part.discountAmount ?? Math.max(0, base - toFiniteNumber(part.subtotalSnapshot)),
  }
}
