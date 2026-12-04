import { WorkOrderStatus } from '@prisma/client';
import {
  isOpenWorkOrder,
  OPEN_WORK_ORDER_WHERE,
  openWorkOrderWarning,
} from './work-order-status';

describe('criterio de OT abierta', () => {
  it.each([
    [WorkOrderStatus.RECEIVED, null, true],
    [WorkOrderStatus.IN_PROGRESS, null, true],
    [WorkOrderStatus.DONE, null, true],
    [WorkOrderStatus.DELIVERED, null, true],
    [WorkOrderStatus.CANCELLED, null, false],
    [WorkOrderStatus.IN_PROGRESS, new Date(), false],
    [WorkOrderStatus.DELIVERED, new Date(), false],
  ])('%s con invoicedAt=%s → abierta=%s', (status, invoicedAt, open) => {
    expect(isOpenWorkOrder({ status, invoicedAt })).toBe(open);
  });

  it('el filtro de Prisma excluye facturadas y canceladas', () => {
    expect(OPEN_WORK_ORDER_WHERE).toEqual({
      invoicedAt: null,
      status: { not: 'CANCELLED' },
    });
  });

  it('avisa solo si está entregada o terminada', () => {
    const wo = (status: WorkOrderStatus) => ({ internalNumber: '123', status });
    expect(openWorkOrderWarning(wo('DELIVERED'))).toBe(
      'La OT 123 está entregada',
    );
    expect(openWorkOrderWarning(wo('DONE'))).toBe('La OT 123 está terminada');
    expect(openWorkOrderWarning(wo('IN_PROGRESS'))).toBeNull();
    expect(openWorkOrderWarning(wo('RECEIVED'))).toBeNull();
  });
});
