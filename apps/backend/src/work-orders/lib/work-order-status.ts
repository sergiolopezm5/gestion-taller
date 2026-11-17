import { WorkOrderPriority, WorkOrderStatus } from '@prisma/client';

/** Orden canónico del ciclo de vida (también el orden de columnas del Kanban). */
export const WORK_ORDER_STATUS_ORDER: WorkOrderStatus[] = [
  WorkOrderStatus.RECEIVED,
  WorkOrderStatus.PENDING_APPROVAL,
  WorkOrderStatus.WAITING_PARTS,
  WorkOrderStatus.PENDING_REPAIR,
  WorkOrderStatus.IN_PROGRESS,
  WorkOrderStatus.DONE,
  WorkOrderStatus.DELIVERED,
  WorkOrderStatus.CANCELLED,
];

export const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  RECEIVED: 'Recibida',
  PENDING_APPROVAL: 'Pendiente de aprobación',
  WAITING_PARTS: 'Esperando piezas',
  PENDING_REPAIR: 'Pendiente de reparación',
  IN_PROGRESS: 'En curso',
  DONE: 'Lista para entregar',
  DELIVERED: 'Entregada',
  CANCELLED: 'Cancelada',
};

/** Estados en los que la OT ya terminó su ciclo (no ocupa el taller). */
export const CLOSED_WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.DELIVERED,
  WorkOrderStatus.CANCELLED,
];

/** Estados en los que el trabajo del taller está terminado o descartado. */
export const FINISHED_WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.DONE,
  WorkOrderStatus.DELIVERED,
  WorkOrderStatus.CANCELLED,
];

/** Estados en los que la OT está bloqueada a la espera de algo externo. */
export const BLOCKED_WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.WAITING_PARTS,
  WorkOrderStatus.PENDING_APPROVAL,
];

/**
 * Transiciones habituales. Cualquier otra transición requiere `force` (solo
 * administradores) para no bloquear correcciones excepcionales.
 */
export const WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> =
  {
    RECEIVED: [
      WorkOrderStatus.PENDING_APPROVAL,
      WorkOrderStatus.WAITING_PARTS,
      WorkOrderStatus.PENDING_REPAIR,
      WorkOrderStatus.IN_PROGRESS,
      WorkOrderStatus.DONE,
      WorkOrderStatus.CANCELLED,
    ],
    PENDING_APPROVAL: [
      WorkOrderStatus.RECEIVED,
      WorkOrderStatus.WAITING_PARTS,
      WorkOrderStatus.PENDING_REPAIR,
      WorkOrderStatus.IN_PROGRESS,
      WorkOrderStatus.DONE,
      WorkOrderStatus.CANCELLED,
    ],
    WAITING_PARTS: [
      WorkOrderStatus.PENDING_APPROVAL,
      WorkOrderStatus.PENDING_REPAIR,
      WorkOrderStatus.IN_PROGRESS,
      WorkOrderStatus.CANCELLED,
    ],
    PENDING_REPAIR: [
      WorkOrderStatus.PENDING_APPROVAL,
      WorkOrderStatus.WAITING_PARTS,
      WorkOrderStatus.IN_PROGRESS,
      WorkOrderStatus.DONE,
      WorkOrderStatus.CANCELLED,
    ],
    IN_PROGRESS: [
      WorkOrderStatus.PENDING_APPROVAL,
      WorkOrderStatus.WAITING_PARTS,
      WorkOrderStatus.PENDING_REPAIR,
      WorkOrderStatus.DONE,
      WorkOrderStatus.CANCELLED,
    ],
    DONE: [WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.DELIVERED],
    DELIVERED: [WorkOrderStatus.DONE],
    CANCELLED: [WorkOrderStatus.RECEIVED],
  };

export function isAllowedTransition(
  from: WorkOrderStatus,
  to: WorkOrderStatus,
): boolean {
  return WORK_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export const WORK_ORDER_PRIORITY_RANK: Record<WorkOrderPriority, number> = {
  URGENT: 3,
  HIGH: 2,
  NORMAL: 1,
  LOW: 0,
};
