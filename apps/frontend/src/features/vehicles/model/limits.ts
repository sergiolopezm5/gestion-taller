/** Longitudes máximas de un vehículo. Mismos valores que el `@MaxLength` de `CreateVehicleDto` / `UpdateVehicleDto` (D-380). */
export const VEHICLE_LIMITS = {
  plateMin: 4,
  plate: 20,
  brand: 60,
  model: 60,
  vin: 40,
  color: 40,
  engineType: 60,
  notes: 2000,
  yearMin: 1886,
  engineCcMin: 1,
} as const
