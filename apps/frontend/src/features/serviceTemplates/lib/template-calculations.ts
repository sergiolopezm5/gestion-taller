import type {
  DecimalLike,
  ServiceTemplate,
  ServiceTemplateLabor,
  ServiceTemplatePart,
} from '@/features/serviceTemplates/model/types'

function toNumber(value: DecimalLike | null | undefined) {
  if (value === null || value === undefined || value === '') return 0
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) ? numeric : 0
}

export function calculateTemplateLaborSubtotal(
  labor: Pick<ServiceTemplateLabor, 'billedMinutes' | 'rateSnapshot' | 'discountPercent'>,
) {
  if (labor.rateSnapshot === null || labor.rateSnapshot === undefined || labor.rateSnapshot === '') return null
  const base = (toNumber(labor.billedMinutes) / 60) * toNumber(labor.rateSnapshot)
  return Math.max(0, base * (1 - toNumber(labor.discountPercent) / 100))
}

export function calculateTemplatePartSubtotal(
  part: Pick<ServiceTemplatePart, 'quantity' | 'unitPriceSnapshot' | 'discountAmount'>,
) {
  if (part.unitPriceSnapshot === null || part.unitPriceSnapshot === undefined || part.unitPriceSnapshot === '') {
    return null
  }
  return Math.max(0, toNumber(part.quantity) * toNumber(part.unitPriceSnapshot) - toNumber(part.discountAmount))
}

export function calculateTemplateEstimatedMinutes(template: Pick<ServiceTemplate, 'labors'>) {
  return (template.labors ?? []).reduce((sum, labor) => sum + (labor.estimatedMinutes ?? 0), 0)
}

export function calculateTemplateEstimatedTotal(template: Pick<ServiceTemplate, 'labors' | 'parts'>) {
  let hasAny = false
  let total = 0

  for (const labor of template.labors ?? []) {
    const subtotal = calculateTemplateLaborSubtotal(labor)
    if (subtotal !== null) {
      hasAny = true
      total += subtotal
    }
  }

  for (const part of template.parts ?? []) {
    const subtotal = calculateTemplatePartSubtotal(part)
    if (subtotal !== null) {
      hasAny = true
      total += subtotal
    }
  }

  return hasAny ? total : null
}
