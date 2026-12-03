import type { ActionMode, ActionStatus, ActionType, AssistantCapabilities, DraftAction } from '@/features/assistant/model/types'

const CLOCK_TYPES: readonly string[] = ['CLOCK_START', 'CLOCK_STOP']

export function isClockAction(action: Pick<DraftAction, 'type'>): boolean {
  return CLOCK_TYPES.includes(action.type)
}

const APPOINTMENT_TYPES: readonly string[] = [
  'CREATE_APPOINTMENT',
  'RESCHEDULE_APPOINTMENT',
  'SET_APPOINTMENT_STATUS',
  'ADD_APPOINTMENT_JOBS',
  'ASSIGN_APPOINTMENT_MECHANIC',
]

/** ¿Acción de agenda (crear cita o tocar una existente)? Al aplicarse hay que refrescar la agenda. */
export function isAppointmentAction(action: Pick<DraftAction, 'type'>): boolean {
  return APPOINTMENT_TYPES.includes(action.type)
}

/** Estados en los que la acción se aplicará al confirmar (`FAILED` se reintenta). */
export function isApplicable(action: Pick<DraftAction, 'status'>): boolean {
  return action.status === 'READY' || action.status === 'FAILED'
}

/**
 * Se puede confirmar si ninguna acción espera una respuesta (`NEEDS_INPUT`) y al menos una es
 * aplicable. Las `BLOCKED` no impiden confirmar el resto; si todas lo están, no hay botón.
 * Una duda `CHOICE` (hueco o cita con opción por defecto) no cambia el estado: la acción llega
 * `READY` con la opción por defecto ya resuelta y se puede confirmar sin tocarla.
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
  createAppointment: 'CREATE_APPOINTMENT',
  rescheduleAppointment: 'RESCHEDULE_APPOINTMENT',
  setAppointmentStatus: 'SET_APPOINTMENT_STATUS',
  addAppointmentJobs: 'ADD_APPOINTMENT_JOBS',
  assignAppointmentMechanic: 'ASSIGN_APPOINTMENT_MECHANIC',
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

/**
 * ¿Lo que se va a aplicar es solo anular o marcar «no se presentó» una cita? El botón principal sale
 * con estilo destructivo (sigue siendo un toque, D-154).
 */
export function isDestructiveOnly(actions: ReadonlyArray<Pick<DraftAction, 'type' | 'status' | 'resolved'>>): boolean {
  const live = actions.filter(isApplicable)
  return (
    live.length > 0 &&
    live.every((action) => {
      const status = action.resolved?.newStatus
      return action.type === 'SET_APPOINTMENT_STATUS' && (status === 'CANCELLED' || status === 'NO_SHOW')
    })
  )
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
  CREATE_APPOINTMENT: 'Crear cita',
  RESCHEDULE_APPOINTMENT: 'Mover cita',
  SET_APPOINTMENT_STATUS: 'Cambiar estado de la cita',
  ADD_APPOINTMENT_JOBS: 'Añadir trabajos a la cita',
  ASSIGN_APPOINTMENT_MECHANIC: 'Asignar mecánico',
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
  vehicleId: 'el vehículo',
  jobs: 'los trabajos',
  slot: 'la hora',
  mechanicId: 'el mecánico',
  appointmentId: 'la cita',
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

/** Acciones cuyos campos todavía se pueden corregir (también las pendientes: las corrige un administrador). */
export function isEditableAction(action: Pick<DraftAction, 'status'>): boolean {
  return (
    action.status === 'READY' ||
    action.status === 'NEEDS_INPUT' ||
    action.status === 'FAILED' ||
    action.status === 'PENDING_APPROVAL'
  )
}
