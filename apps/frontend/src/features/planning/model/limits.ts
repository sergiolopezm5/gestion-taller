import { VISIT_LABEL_MAX } from '@/features/planning/lib/visits'

/** Longitudes máximas de las visitas (WorkSlot). Mismos valores que el `@MaxLength` de los DTO de `work-slots` (D-363). */
export const WORK_SLOT_LIMITS = {
  label: VISIT_LABEL_MAX,
  notes: 1000,
} as const

/** Longitudes máximas de los elevadores. Mismo valor que el `@MaxLength` de `capacity.dto.ts`. */
export const BAY_LIMITS = {
  name: 60,
} as const
