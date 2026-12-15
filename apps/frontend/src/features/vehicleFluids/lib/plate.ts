/** Iguales que `apps/backend/src/vehicle-fluids/lib/plate.ts`: si no pasa, no se pide nada. */
export function normalizeFluidPlate(raw: string | null | undefined): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

const CURRENT_PLATE = /^\d{4}[BCDFGHJKLMNPRSTVWXYZ]{3}$/
const PROVINCIAL_PLATE = /^[A-Z]{1,2}\d{4}[A-Z]{0,2}$/

export function isSpanishPlate(plate: string): boolean {
  return CURRENT_PLATE.test(plate) || PROVINCIAL_PLATE.test(plate)
}

/** Matrícula normalizada y válida, o `null`. */
export function validFluidPlate(raw: string | null | undefined): string | null {
  const plate = normalizeFluidPlate(raw)
  return isSpanishPlate(plate) ? plate : null
}
