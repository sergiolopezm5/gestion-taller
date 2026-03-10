export function formatWorkOrderDisplay(value?: {
  internalNumber?: string | null
} | null) {
  if (!value) return '-'
  if (value.internalNumber?.trim()) return value.internalNumber.trim()
  return '-'
}

export function formatVehicleDisplay(value?: {
  plate?: string | null
  brand?: string | null
  model?: string | null
  vin?: string | null
} | null) {
  if (!value) return '-'

  const parts: string[] = []
  const plate = value.plate?.trim()
  const brandModel = [value.brand?.trim(), value.model?.trim()].filter(Boolean).join(' ').trim()
  const vin = value.vin?.trim()

  if (plate) parts.push(plate)
  if (brandModel) parts.push(brandModel)
  if (vin) parts.push(vin)

  return parts.length > 0 ? parts.join(' · ') : '-'
}
