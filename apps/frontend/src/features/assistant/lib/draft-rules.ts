import type { ActionStatus, ActionType, DraftAction } from '@/features/assistant/model/types'

const CLOCK_TYPES: readonly string[] = ['CLOCK_START', 'CLOCK_STOP']

export function isClockAction(action: Pick<DraftAction, 'type'>): boolean {
  return CLOCK_TYPES.includes(action.type)
}

/**
 * En T-0019a solo los fichajes tienen tarjeta interactiva; el resto (mano de obra, material,
 * crear OT y tipos desconocidos) se enseña de solo lectura.
 */
export function isReadOnlyAction(action: Pick<DraftAction, 'type'>): boolean {
  return !isClockAction(action)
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

const TYPE_LABELS: Record<string, string> = {
  CLOCK_START: 'Empezar fichaje',
  CLOCK_STOP: 'Parar fichaje',
  ADD_LABOR: 'Apuntar mano de obra',
  ADD_MATERIAL: 'Añadir material',
  CREATE_WORK_ORDER: 'Crear orden de trabajo',
}

/** Nombre legible del tipo; uno desconocido (de T-0019b o posterior) sale como "Acción". */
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
}

/** "la orden de trabajo", "el trabajo"… para textos como "Elige la orden de trabajo". */
export function doubtLabel(field: string): string {
  return DOUBT_LABELS[field] ?? 'una opción'
}
