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
