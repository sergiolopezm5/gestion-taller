/** Longitudes máximas de las plantillas de inspección, sus secciones y sus puntos (D-382). Mismos valores que el `@MaxLength` de sus DTO. */
export const INSPECTION_TEMPLATE_LIMITS = {
  name: 200,
  description: 2000,
  sectionTitle: 200,
  sectionDescription: 2000,
  itemTitle: 200,
  itemDescription: 2000,
} as const
