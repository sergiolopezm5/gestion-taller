import type { WorkOrderPriority, WorkOrderStatus } from '@/features/workOrders/model/types'

/** Orden del ciclo de vida (coincide con el backend). */
export const WORK_ORDER_STATUS_ORDER: WorkOrderStatus[] = [
  'RECEIVED',
  'PENDING_APPROVAL',
  'WAITING_PARTS',
  'PENDING_REPAIR',
  'IN_PROGRESS',
  'DONE',
  'DELIVERED',
  'CANCELLED',
]

export const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  RECEIVED: 'Recibida',
  PENDING_APPROVAL: 'Pendiente de aprobación',
  WAITING_PARTS: 'Esperando piezas',
  PENDING_REPAIR: 'Pendiente de reparación',
  IN_PROGRESS: 'En curso',
  DONE: 'Lista para entregar',
  DELIVERED: 'Entregada',
  CANCELLED: 'Cancelada',
}

export const WORK_ORDER_STATUS_HINTS: Record<WorkOrderStatus, string> = {
  RECEIVED: 'Vehículo recibido, pendiente de empezar o diagnosticar.',
  PENDING_APPROVAL: 'Presupuesto enviado: esperando el visto bueno del cliente.',
  WAITING_PARTS: 'Bloqueada hasta que lleguen las piezas pedidas.',
  PENDING_REPAIR: 'Todo listo para continuar: falta asignarle hueco.',
  IN_PROGRESS: 'Se está trabajando en el vehículo.',
  DONE: 'Trabajo terminado: avisar al cliente para recogerlo.',
  DELIVERED: 'El cliente ya se ha llevado el vehículo.',
  CANCELLED: 'La orden se ha descartado.',
}

/** Mismo mapa que el backend; el resto requiere "forzar" (solo admin). */
export const WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  RECEIVED: ['PENDING_APPROVAL', 'WAITING_PARTS', 'PENDING_REPAIR', 'IN_PROGRESS', 'DONE', 'CANCELLED'],
  PENDING_APPROVAL: ['RECEIVED', 'WAITING_PARTS', 'PENDING_REPAIR', 'IN_PROGRESS', 'DONE', 'CANCELLED'],
  WAITING_PARTS: ['PENDING_APPROVAL', 'PENDING_REPAIR', 'IN_PROGRESS', 'CANCELLED'],
  PENDING_REPAIR: ['PENDING_APPROVAL', 'WAITING_PARTS', 'IN_PROGRESS', 'DONE', 'CANCELLED'],
  IN_PROGRESS: ['PENDING_APPROVAL', 'WAITING_PARTS', 'PENDING_REPAIR', 'DONE', 'CANCELLED'],
  DONE: ['IN_PROGRESS', 'DELIVERED'],
  DELIVERED: ['DONE'],
  CANCELLED: ['RECEIVED'],
}

export function isAllowedTransition(from: WorkOrderStatus, to: WorkOrderStatus) {
  return WORK_ORDER_TRANSITIONS[from]?.includes(to) ?? false
}

export const CLOSED_WORK_ORDER_STATUSES: WorkOrderStatus[] = ['DELIVERED', 'CANCELLED']
export const FINISHED_WORK_ORDER_STATUSES: WorkOrderStatus[] = ['DONE', 'DELIVERED', 'CANCELLED']
export const BLOCKED_WORK_ORDER_STATUSES: WorkOrderStatus[] = ['WAITING_PARTS', 'PENDING_APPROVAL']

export type StatusTone = 'neutral' | 'info' | 'warning' | 'danger' | 'success' | 'primary' | 'muted'

export const WORK_ORDER_STATUS_TONES: Record<WorkOrderStatus, StatusTone> = {
  RECEIVED: 'neutral',
  PENDING_APPROVAL: 'warning',
  WAITING_PARTS: 'danger',
  PENDING_REPAIR: 'primary',
  IN_PROGRESS: 'info',
  DONE: 'success',
  DELIVERED: 'muted',
  CANCELLED: 'muted',
}

/** Clases de color por tono (solo tokens semánticos). */
export const TONE_CLASSES: Record<StatusTone, { badge: string; dot: string; border: string }> = {
  neutral: { badge: 'bg-muted text-foreground ring-1 ring-border', dot: 'bg-foreground/60', border: 'border-l-foreground/40' },
  info: { badge: 'bg-info/10 text-info ring-1 ring-info/25', dot: 'bg-info', border: 'border-l-info' },
  warning: { badge: 'bg-warning/10 text-warning ring-1 ring-warning/25', dot: 'bg-warning', border: 'border-l-warning' },
  danger: { badge: 'bg-destructive/10 text-destructive ring-1 ring-destructive/25', dot: 'bg-destructive', border: 'border-l-destructive' },
  success: { badge: 'bg-success/10 text-success ring-1 ring-success/25', dot: 'bg-success', border: 'border-l-success' },
  primary: { badge: 'bg-primary/10 text-primary ring-1 ring-primary/25', dot: 'bg-primary', border: 'border-l-primary' },
  muted: { badge: 'bg-muted text-muted-foreground ring-1 ring-border', dot: 'bg-muted-foreground/60', border: 'border-l-muted-foreground/40' },
}

export const WORK_ORDER_PRIORITY_LABELS: Record<WorkOrderPriority, string> = {
  LOW: 'Baja',
  NORMAL: 'Normal',
  HIGH: 'Alta',
  URGENT: 'Urgente',
}

export const WORK_ORDER_PRIORITY_ORDER: WorkOrderPriority[] = ['URGENT', 'HIGH', 'NORMAL', 'LOW']

export const WORK_ORDER_PRIORITY_TONES: Record<WorkOrderPriority, StatusTone> = {
  LOW: 'muted',
  NORMAL: 'neutral',
  HIGH: 'warning',
  URGENT: 'danger',
}

export const STATUS_CHANGE_SOURCE_LABELS: Record<'MANUAL' | 'BOARD' | 'AUTO', string> = {
  MANUAL: 'Manual',
  BOARD: 'Tablero',
  AUTO: 'Automático',
}
