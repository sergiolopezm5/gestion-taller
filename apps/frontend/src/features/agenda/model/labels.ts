import type { AgendaEventType } from '@/features/agenda/model/types'

export const AGENDA_EVENT_TYPE_LABELS: Record<AgendaEventType, string> = {
  WORK: 'Trabajo',
  MEDICAL: 'Médico',
  COURSE: 'Curso / formación',
  ABSENCE: 'Ausencia / vacaciones',
  PERSONAL: 'Personal',
  CLOSURE: 'Taller cerrado / festivo',
  OTHER: 'Otro',
}
