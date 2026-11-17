import type { WorkflowCardMode, WorkflowCardPrefs } from '@/features/workflow/model/types'

export type WorkflowCardFieldGroup = 'Orden de trabajo' | 'Planificación y taller' | 'Cliente' | 'Vehículo'

export type WorkflowCardFieldDefinition = {
  key: string
  label: string
  group: WorkflowCardFieldGroup
  defaultVisibleStandard: boolean
  defaultVisibleCondensed: boolean
  /** Campo añadido con la planificación: se muestra por defecto aunque ya hubiera preferencias guardadas. */
  isNew?: boolean
}

/**
 * Campos que se pueden mostrar en la tarjeta del tablero ("Modificar tarjetas").
 * Las claves se guardan en las preferencias del usuario: no renombrarlas.
 */
export const workflowCardFieldCatalog: WorkflowCardFieldDefinition[] = [
  { key: 'priority', label: 'Prioridad', group: 'Orden de trabajo', defaultVisibleStandard: true, defaultVisibleCondensed: true },
  { key: 'tags', label: 'Etiquetas', group: 'Orden de trabajo', defaultVisibleStandard: true, defaultVisibleCondensed: false },
  { key: 'km', label: 'Kilometraje', group: 'Orden de trabajo', defaultVisibleStandard: true, defaultVisibleCondensed: false },
  { key: 'consentGiven', label: 'Consentimiento', group: 'Orden de trabajo', defaultVisibleStandard: true, defaultVisibleCondensed: false },
  { key: 'createdAt', label: 'Creación', group: 'Orden de trabajo', defaultVisibleStandard: true, defaultVisibleCondensed: false },
  { key: 'promisedAt', label: 'Entrega prometida', group: 'Planificación y taller', defaultVisibleStandard: true, defaultVisibleCondensed: true, isNew: true },
  { key: 'nextSlot', label: 'Próximo trabajo planificado', group: 'Planificación y taller', defaultVisibleStandard: true, defaultVisibleCondensed: false, isNew: true },
  { key: 'progress', label: 'Progreso de tareas y horas', group: 'Planificación y taller', defaultVisibleStandard: true, defaultVisibleCondensed: false, isNew: true },
  { key: 'mechanics', label: 'Mecánicos / cronómetro en marcha', group: 'Planificación y taller', defaultVisibleStandard: true, defaultVisibleCondensed: false, isNew: true },
  { key: 'shelf', label: 'Estantería', group: 'Planificación y taller', defaultVisibleStandard: true, defaultVisibleCondensed: true, isNew: true },
  { key: 'pendingParts', label: 'Piezas pendientes', group: 'Planificación y taller', defaultVisibleStandard: true, defaultVisibleCondensed: true, isNew: true },
  { key: 'daysInStatus', label: 'Días en el estado', group: 'Planificación y taller', defaultVisibleStandard: false, defaultVisibleCondensed: false, isNew: true },
  { key: 'customer.name', label: 'Cliente', group: 'Cliente', defaultVisibleStandard: true, defaultVisibleCondensed: true },
  { key: 'customer.phone', label: 'Teléfono cliente', group: 'Cliente', defaultVisibleStandard: true, defaultVisibleCondensed: false },
  { key: 'vehicle.plate', label: 'Matrícula', group: 'Vehículo', defaultVisibleStandard: true, defaultVisibleCondensed: true },
  { key: 'vehicle.brandModel', label: 'Marca / Modelo', group: 'Vehículo', defaultVisibleStandard: true, defaultVisibleCondensed: false },
  { key: 'vehicle.vin', label: 'VIN', group: 'Vehículo', defaultVisibleStandard: false, defaultVisibleCondensed: false },
]

export const workflowCardFieldMap = new Map(workflowCardFieldCatalog.map((field) => [field.key, field]))

export const ALL_WORKFLOW_CARD_FIELD_KEYS = workflowCardFieldCatalog.map((field) => field.key)

function isDefaultVisible(field: WorkflowCardFieldDefinition, mode: WorkflowCardMode) {
  return mode === 'STANDARD' ? field.defaultVisibleStandard : field.defaultVisibleCondensed
}

export function getDefaultVisibleFieldKeys(mode: WorkflowCardMode) {
  return workflowCardFieldCatalog.filter((field) => isDefaultVisible(field, mode)).map((field) => field.key)
}

/**
 * Campos visibles según las preferencias guardadas. Un campo nuevo que el usuario
 * nunca ha decidido (no está en `fieldOrder`) usa su valor por defecto, para que
 * las tarjetas ya personalizadas también lo muestren.
 */
export function resolveVisibleFieldKeys(
  prefs: Pick<WorkflowCardPrefs, 'mode' | 'visibleFields' | 'fieldOrder'> | null | undefined,
  mode: WorkflowCardMode = prefs?.mode ?? 'STANDARD',
) {
  if (!prefs?.visibleFields?.length) return new Set(getDefaultVisibleFieldKeys(mode))
  const decided = new Set([...(prefs.fieldOrder ?? []), ...prefs.visibleFields])
  const visible = new Set(prefs.visibleFields.filter((key) => workflowCardFieldMap.has(key)))
  for (const field of workflowCardFieldCatalog) {
    if (field.isNew && !decided.has(field.key) && isDefaultVisible(field, mode)) visible.add(field.key)
  }
  return visible
}
