/** Longitudes máximas de servicios y mano de obra de la OT. Mismos valores que el `@MaxLength` de sus DTO de create y update (D-380). */
export const WORK_ORDER_SERVICE_LIMITS = {
  name: 200,
  description: 2000,
  note: 2000,
  laborName: 200,
  laborDescription: 2000,
} as const
