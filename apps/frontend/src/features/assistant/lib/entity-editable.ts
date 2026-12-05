import type { DraftAction, EntityKind } from '@/features/assistant/model/types'

/** Qué tipos de dato tienen editor en cada acción. Lo demás (p. ej. el fichaje que se para) es solo lectura. */
const EDITABLE: Record<string, ReadonlyArray<EntityKind>> = {
  CLOCK_START: ['WORK_ORDER', 'PLATE', 'JOB', 'NOTE'],
  ADD_LABOR: ['WORK_ORDER', 'PLATE', 'JOB', 'DURATION', 'RATE', 'NOTE'],
  ADD_MATERIAL: ['WORK_ORDER', 'PLATE', 'JOB', 'MATERIAL', 'QUANTITY'],
  CREATE_WORK_ORDER: ['PLATE', 'PERSON', 'PHONE', 'JOB'],
  CREATE_APPOINTMENT: ['PLATE', 'PERSON', 'PHONE', 'JOB', 'DURATION', 'DAY', 'TIME', 'MECHANIC', 'NOTE'],
  RESCHEDULE_APPOINTMENT: ['APPOINTMENT', 'DAY', 'TIME', 'MECHANIC'],
  SET_APPOINTMENT_STATUS: ['APPOINTMENT', 'STATUS'],
  ADD_APPOINTMENT_JOBS: ['APPOINTMENT', 'JOB', 'DURATION'],
  ASSIGN_APPOINTMENT_MECHANIC: ['APPOINTMENT', 'MECHANIC'],
}

/** ¿Hay un control para corregir este tipo de dato en esta acción? */
export function hasEntityEditor(action: Pick<DraftAction, 'type'>, kind: EntityKind): boolean {
  return EDITABLE[action.type]?.includes(kind) ?? false
}
