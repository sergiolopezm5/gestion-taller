export const TEMPORARY_VEHICLE_TEXT_MAX_LENGTH = 60

export type TemporaryVehicleValue = { plate: string; brand: string; model: string }

/** `Temporal · 9999 ZZZ · Seat Ibiza` (marca y modelo solo si existen). */
export function temporaryVehicleDisplay({ plate, brand, model }: TemporaryVehicleValue) {
  const brandModel = [brand.trim(), model.trim()].filter(Boolean).join(' ')
  return ['Temporal', plate.trim(), brandModel].filter(Boolean).join(' · ')
}
