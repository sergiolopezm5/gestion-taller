import type { ActionMode, ActionStatus, ActionType, AssistantCapabilities, DraftAction } from '@/features/assistant/model/types'

const CLOCK_TYPES: readonly string[] = ['CLOCK_START', 'CLOCK_STOP']

export function isClockAction(action: Pick<DraftAction, 'type'>): boolean {
  return CLOCK_TYPES.includes(action.type)
}

/** Estados en los que la acción se aplicará al confirmar (`FAILED` se reintenta). */
export function isApplicable(action: Pick<DraftAction, 'status'>): boolean {
  return action.status === 'READY' || action.status === 'FAILED'
}

/**
 * Se puede confirmar si ninguna acción espera una respuesta (`NEEDS_INPUT`) y al menos una es
 * aplicable. Las `BLOCKED` no impiden confirmar el resto; si todas lo están, no hay botón.
 */
export function canConfirm(actions: ReadonlyArray<Pick<DraftAction, 'status'>>): boolean {
  if (actions.some((action) => action.status === 'NEEDS_INPUT')) return false
  return actions.some(isApplicable)
}

/** ¿Hay dudas por resolver? */
export function hasPendingDoubts(actions: ReadonlyArray<Pick<DraftAction, 'status'>>): boolean {
  return actions.some((action) => action.status === 'NEEDS_INPUT')
}

/** ¿Todas las acciones están bloqueadas (no hay nada que confirmar)? */
export function allBlocked(actions: ReadonlyArray<Pick<DraftAction, 'status'>>): boolean {
  return actions.length > 0 && actions.every((action) => action.status === 'BLOCKED')
}

export const ACTION_TYPES = {
  addLabor: 'ADD_LABOR',
  addMaterial: 'ADD_MATERIAL',
  createWorkOrder: 'CREATE_WORK_ORDER',
} as const

/** Cómo se aplicará la acción para quien mira: `TAP` se aplica al confirmar, `APPROVAL` pasa a un administrador. */
export function actionMode(
  action: Pick<DraftAction, 'type'>,
  capabilities: Pick<AssistantCapabilities, 'actions'> | null | undefined,
): ActionMode | null {
  // Un fichaje siempre pide el toque de confirmación (D-088), diga lo que diga el mapa.
  if (isClockAction(action)) return 'TAP'
  return capabilities?.actions?.[action.type]?.mode ?? null
}

/**
 * Texto del botón principal. `Reintentar` si hay fallos; `Enviar a aprobar` si lo que se va a
 * aplicar lo aprueba un administrador; `Confirmar` si se aplica ya; los dos a la vez, mezclado.
 */
export function primaryActionLabel(
  actions: ReadonlyArray<Pick<DraftAction, 'type' | 'status'>>,
  capabilities: Pick<AssistantCapabilities, 'actions'> | null | undefined,
): string {
  const live = actions.filter(isApplicable)
  if (live.some((action) => action.status === 'FAILED')) return 'Reintentar'
  const modes = live.map((action) => actionMode(action, capabilities))
  const approval = modes.filter((mode) => mode === 'APPROVAL').length
  if (approval === 0) return 'Confirmar'
  return approval === modes.length ? 'Enviar a aprobar' : 'Aplicar y enviar a aprobar'
}

/** Texto del botón mientras se aplica. */
export function primaryActionBusyLabel(label: string): string {
  return label === 'Confirmar' || label === 'Reintentar' ? 'Aplicando…' : 'Enviando…'
}

/** ¿Alguna acción ya se aplicó? Repetir la orden la duplicaría. */
export function hasAppliedActions(actions: ReadonlyArray<Pick<DraftAction, 'status'>>): boolean {
  return actions.some((action) => action.status === 'APPLIED')
}

const REDICTATE_MISSING: Record<string, string> = {
  PLAN: 'Tu plan no incluye el asistente con IA.',
  AI_CONFIG: 'Falta configurar el proveedor de IA en Ajustes > Asistente.',
}

/** Motivo (plan o IA sin configurar) por el que «Volver a hablar» no está disponible, o `null`. */
export function redictateMissingReason(capabilities: Pick<AssistantCapabilities, 'missing'> | null | undefined): string | null {
  for (const missing of capabilities?.missing ?? []) {
    const reason = REDICTATE_MISSING[missing]
    if (reason) return reason
  }
  return null
}

const TYPE_LABELS: Record<string, string> = {
  CLOCK_START: 'Empezar fichaje',
  CLOCK_STOP: 'Parar fichaje',
  ADD_LABOR: 'Apuntar mano de obra',
  ADD_MATERIAL: 'Añadir material',
  CREATE_WORK_ORDER: 'Crear orden de trabajo',
}

/** Nombre legible del tipo; uno desconocido sale como "Acción". */
export function actionTypeLabel(type: ActionType): string {
  return TYPE_LABELS[type] ?? 'Acción'
}

const STATUS_LABELS: Record<string, string> = {
  READY: 'Lista',
  NEEDS_INPUT: 'Falta un dato',
  BLOCKED: 'No disponible',
  PENDING_APPROVAL: 'Pendiente de aprobación',
  APPLIED: 'Hecha',
  FAILED: 'No se pudo aplicar',
  REJECTED: 'Rechazada',
}

export function actionStatusLabel(status: ActionStatus): string {
  return STATUS_LABELS[status] ?? 'Pendiente'
}

/** Valor de texto de `resolved[key]`, o `null` si no es una cadena no vacía. */
export function resolvedText(action: Pick<DraftAction, 'resolved'>, key: string): string | null {
  const value = action.resolved?.[key]
  return typeof value === 'string' && value.trim() ? value : null
}

const DOUBT_LABELS: Record<string, string> = {
  workOrderId: 'la orden de trabajo',
  workOrderServiceId: 'el trabajo',
  workOrderServiceLaborId: 'la mano de obra',
  serviceId: 'el trabajo',
  minutes: 'el tiempo',
  inventoryItemId: 'el material',
  quantity: 'la cantidad',
  unit: 'la unidad',
  vehicleId: 'el vehículo',
  jobs: 'los trabajos',
}

/** "la orden de trabajo", "el trabajo"… para textos como "Elige la orden de trabajo". */
export function doubtLabel(field: string): string {
  if (/^jobs\[\d+\]\.estimatedMinutes$/.test(field)) return 'el tiempo del trabajo'
  return DOUBT_LABELS[field] ?? 'una opción'
}

/** OT a la que llevó la acción: la creada (`result`) o la afectada (`resolved`). */
export function appliedWorkOrderId(action: Pick<DraftAction, 'resolved' | 'result'>): string | null {
  const created = action.result?.workOrderId
  if (typeof created === 'string' && created) return created
  const affected = action.resolved?.workOrderId
  return typeof affected === 'string' && affected ? affected : null
}

/** El bloqueo de «crear OT» cuando el vehículo no existe en el taller. */
export function isVehicleMissingReason(reason: string | null | undefined): boolean {
  return Boolean(reason && /da de alta el veh[ií]culo/i.test(reason))
}

/** Acciones cuyos campos todavía se pueden corregir (también las pendientes: las corrige un administrador). */
export function isEditableAction(action: Pick<DraftAction, 'status'>): boolean {
  return (
    action.status === 'READY' ||
    action.status === 'NEEDS_INPUT' ||
    action.status === 'FAILED' ||
    action.status === 'PENDING_APPROVAL'
  )
}
