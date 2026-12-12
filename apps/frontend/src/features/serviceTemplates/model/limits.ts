/**
 * Longitudes máximas de las plantillas de servicio, su mano de obra y sus materiales (D-382).
 * Mismos valores que el `@MaxLength` de sus DTO y nunca mayores que los de la OT, adonde se copian al aplicar la plantilla.
 */
export const SERVICE_TEMPLATE_LIMITS = {
  name: 200,
  description: 2000,
  laborName: 200,
  laborDescription: 2000,
  partName: 200,
  placeholderLabel: 200,
  placeholderCategory: 60,
  reference: 60,
  unit: 60,
} as const
