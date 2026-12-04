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
export const WORK_ORDER_TRANSITIONS: Record<
  WorkOrderStatus,
  WorkOrderStatus[]
> = {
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

/**
 * Criterio único de "OT abierta" para apuntar trabajo (fichaje, mano de obra, material, crear
 * OT y búsquedas del asistente): no facturada y no cancelada. Entregada o terminada sigue
 * siendo destino válido, con aviso (`openWorkOrderWarning`). No sustituye a los filtros de
 * dashboard, organizer, shop-day ni workflow, que tienen su propia noción de "activa".
 */
export const OPEN_WORK_ORDER_WHERE = {
  invoicedAt: null,
  status: { not: WorkOrderStatus.CANCELLED },
} as const;

export function isOpenWorkOrder(wo: {
  status: WorkOrderStatus;
  invoicedAt?: Date | null;
}): boolean {
  return !wo.invoicedAt && wo.status !== WorkOrderStatus.CANCELLED;
}

/** Aviso (no bloqueo) para una OT abierta que ya terminó su ciclo; null si no hace falta. */
export function openWorkOrderWarning(wo: {
  internalNumber: string;
  status: WorkOrderStatus;
}): string | null {
  if (wo.status === WorkOrderStatus.DELIVERED)
    return `La OT ${wo.internalNumber} está entregada`;
  if (wo.status === WorkOrderStatus.DONE)
    return `La OT ${wo.internalNumber} está terminada`;
  return null;
}
