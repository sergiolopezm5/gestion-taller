import type { AgendaMode, BayType, WorkSlotStatus, WorkSlotWaitingReason } from '@/features/planning/model/types'

export const AGENDA_MODE_OPTIONS: Array<{ value: AgendaMode; title: string; description: string }> = [
  {
    value: 'CAPACITY',
    title: 'Capacidad global',
    description: 'Horas del taller × trabajos a la vez. Lo más sencillo: no se asigna mecánico al dar la cita.',
  },
  {
    value: 'MECHANICS',
    title: 'Por mecánico',
    description: 'Cada mecánico tiene su horario y sus ausencias. Las citas se reparten entre ellos.',
  },
  {
    value: 'MIXED',
    title: 'Mecánico + elevador',
    description: 'Como "por mecánico", y además los trabajos que lo necesitan reservan un elevador libre.',
  },
  {
    value: 'BAYS',
    title: 'Por elevador / puesto',
    description: 'La capacidad la marcan los elevadores o puestos de trabajo, sin asignar mecánico.',
  },
]

export const BAY_TYPE_LABELS: Record<BayType, string> = {
  LIFT: 'Elevador',
  PIT: 'Foso',
  BOX: 'Box / puesto',
  OTHER: 'Otro',
}

export const WORK_SLOT_STATUS_LABELS: Record<WorkSlotStatus, string> = {
  UNSCHEDULED: 'Sin fecha',
  PLANNED: 'Planificado',
  IN_PROGRESS: 'En curso',
  DONE: 'Hecho',
  CANCELLED: 'Cancelado',
}

export const WAITING_REASON_LABELS: Record<WorkSlotWaitingReason, string> = {
  PARTS: 'Esperando piezas',
  APPROVAL: 'Esperando aprobación',
  OTHER: 'Pendiente',
}

export const WEEKDAYS: Array<{ key: string; short: string; long: string }> = [
  { key: '1', short: 'L', long: 'Lunes' },
  { key: '2', short: 'M', long: 'Martes' },
  { key: '3', short: 'X', long: 'Miércoles' },
  { key: '4', short: 'J', long: 'Jueves' },
  { key: '5', short: 'V', long: 'Viernes' },
  { key: '6', short: 'S', long: 'Sábado' },
  { key: '7', short: 'D', long: 'Domingo' },
]

/** Paleta para colorear mecánicos en calendarios (elegible en Ajustes). */
export const MECHANIC_COLORS = ['#2563EB', '#16A34A', '#D97706', '#DC2626', '#7C3AED', '#0891B2', '#DB2777', '#4B5563']
