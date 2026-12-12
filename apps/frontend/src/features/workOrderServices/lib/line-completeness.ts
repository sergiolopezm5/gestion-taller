import { toFiniteNumber } from '@/features/workOrders/lib/work-order-pricing'
import { formatDecimal } from '@/shared/lib/format'

type Value = string | number | null | undefined

export type MissingField = 'tiempo' | 'precio' | 'cantidad' | 'impuesto'

function isEmpty(value: Value) {
  return value === null || value === undefined || value === ''
}

/** Une los datos que faltan: «Falta tiempo y precio». Vacío si no falta nada. */
export function formatMissing(missing: MissingField[]) {
  if (missing.length === 0) return ''
  const head = missing.slice(0, -1).join(', ')
  const text = missing.length > 1 ? `${head} y ${missing[missing.length - 1]}` : missing[0]
  return `Falta ${text}`
}

/** `taxPercent` nulo = el taller no ha configurado el impuesto por defecto. */
export function getLaborMissing(
  labor: { billedMinutes: Value; rateSnapshot: Value },
  taxPercent: Value,
): MissingField[] {
  const missing: MissingField[] = []
  if (!(toFiniteNumber(labor.billedMinutes) > 0)) missing.push('tiempo')
  if (isEmpty(labor.rateSnapshot)) missing.push('precio')
  if (isEmpty(taxPercent)) missing.push('impuesto')
  return missing
}

export function getPartMissing(
  part: { quantity: Value; unitPrice: Value },
  taxPercent: Value,
): MissingField[] {
  const missing: MissingField[] = []
  if (!(toFiniteNumber(part.quantity) > 0)) missing.push('cantidad')
  if (isEmpty(part.unitPrice)) missing.push('precio')
  if (isEmpty(taxPercent)) missing.push('impuesto')
  return missing
}

/** «21 %», o «—» si el taller no tiene impuesto por defecto. */
export function formatTaxPercent(taxPercent: Value) {
  return isEmpty(taxPercent) ? '—' : `${formatDecimal(taxPercent)} %`
}
