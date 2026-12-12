/** Longitudes máximas de un evento de agenda. Mismos valores que el `@MaxLength` de `CreateAgendaEventDto` / `UpdateAgendaEventDto`. */
export const AGENDA_LIMITS = {
  title: 200,
  notes: 2000,
  color: 40,
} as const
