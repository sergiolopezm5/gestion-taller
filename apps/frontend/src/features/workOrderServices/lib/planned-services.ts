export type PlannedServiceDraft = {
  rowId: string
  name: string
  durationHours: number | ''
  durationMinutes: number | ''
  description: string
}

export type PlannedServiceInput = {
  name: string
  description: string | null
  durationMinutes: number
}

export type PlannedServiceValidationErrors = Record<
  string,
  { name?: string; duration?: string }
>

export function splitPlannedServiceDuration(totalMinutes: number | '') {
  if (totalMinutes === '') {
    return { durationHours: '' as const, durationMinutes: '' as const }
  }

  const safeMinutes = Math.max(0, Math.floor(totalMinutes))
  return {
    durationHours: Math.floor(safeMinutes / 60),
    durationMinutes: safeMinutes % 60,
  }
}

export function getPlannedServiceDurationMinutes(service: PlannedServiceDraft) {
  const hours =
    typeof service.durationHours === 'number' && Number.isFinite(service.durationHours)
      ? service.durationHours
      : 0
  const minutes =
    typeof service.durationMinutes === 'number' && Number.isFinite(service.durationMinutes)
      ? service.durationMinutes
      : 0
  return hours * 60 + minutes
}

export function createPlannedServiceDraft({
  name = '',
  durationMinutes = '',
  description = '',
}: {
  name?: string
  durationMinutes?: number | ''
  description?: string
} = {}): PlannedServiceDraft {
  return {
    rowId: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name,
    ...splitPlannedServiceDuration(durationMinutes),
    description,
  }
}

export function normalizePlannedServices(rows: PlannedServiceDraft[]): PlannedServiceInput[] {
  return rows.map((row) => ({
    name: row.name.trim(),
    description: row.description.trim() || null,
    durationMinutes: getPlannedServiceDurationMinutes(row),
  }))
}

export function validatePlannedServices(
  rows: PlannedServiceDraft[],
): PlannedServiceValidationErrors {
  return Object.fromEntries(
    rows.map((row) => {
      const hoursAreValid =
        row.durationHours === '' ||
        (Number.isInteger(row.durationHours) && row.durationHours >= 0)
      const minutesAreValid =
        row.durationMinutes === '' ||
        (Number.isInteger(row.durationMinutes) &&
          row.durationMinutes >= 0 &&
          row.durationMinutes <= 59)

      return [
        row.rowId,
        {
          name: row.name.trim() ? undefined : 'El nombre del servicio es obligatorio.',
          duration:
            !hoursAreValid || !minutesAreValid
              ? 'Introduce horas enteras y minutos entre 0 y 59.'
              : getPlannedServiceDurationMinutes(row) <= 0
                ? 'La duración debe ser superior a 0 minutos.'
                : undefined,
        },
      ]
    }),
  ) as PlannedServiceValidationErrors
}

export function hasPlannedServiceValidationErrors(
  errors: PlannedServiceValidationErrors,
) {
  return Object.values(errors).some((error) => error.name || error.duration)
}
