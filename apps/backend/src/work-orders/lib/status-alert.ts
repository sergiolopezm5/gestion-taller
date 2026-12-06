import { WorkOrderStatus } from '@prisma/client';
import { CLOSED_WORK_ORDER_STATUSES } from './work-order-status';

/** Límite mínimo configurable para el aviso por tiempo en estado (minutos). */
export const STATUS_ALERT_MIN_MINUTES = 5;
/** Límite máximo configurable: 60 días (minutos). */
export const STATUS_ALERT_MAX_MINUTES = 60 * 24 * 60;

export type StatusAlert = {
  overdue: boolean;
  minutesInStatus: number;
  limitMinutes: number | null;
  overdueMinutes: number;
};

/** Los estados finales (entregada, cancelada) no admiten aviso por tiempo. */
export function canHaveStatusAlert(status: WorkOrderStatus) {
  return !CLOSED_WORK_ORDER_STATUSES.includes(status);
}

export function computeStatusAlert(
  order: {
    status: WorkOrderStatus;
    statusChangedAt: Date;
    invoicedAt: Date | null;
  },
  limitMinutes: number | null | undefined,
  now: Date,
): StatusAlert {
  const elapsedMs = Math.max(
    0,
    now.getTime() - order.statusChangedAt.getTime(),
  );
  const minutesInStatus = Math.floor(elapsedMs / 60_000);
  const applies =
    limitMinutes != null &&
    canHaveStatusAlert(order.status) &&
    !order.invoicedAt;
  if (!applies) {
    return {
      overdue: false,
      minutesInStatus,
      limitMinutes: null,
      overdueMinutes: 0,
    };
  }
  const overdue = elapsedMs > limitMinutes * 60_000;
  return {
    overdue,
    minutesInStatus,
    limitMinutes,
    overdueMinutes: overdue ? Math.max(0, minutesInStatus - limitMinutes) : 0,
  };
}
