/** Longitudes máximas de los materiales de la OT. Mismos valores que el `@MaxLength` de `CreateWorkOrderPartDto` / `UpdateWorkOrderPartDto` (D-380). */
export const WORK_ORDER_PART_LIMITS = {
  name: 200,
  placeholderLabel: 200,
  reference: 60,
  unit: 60,
  placeholderCategory: 60,
} as const
