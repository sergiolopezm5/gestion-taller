import { WorkOrderStatus } from '@prisma/client';
import { canHaveStatusAlert, computeStatusAlert } from './status-alert';

describe('computeStatusAlert', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  const ago = (minutes: number, extraMs = 0) =>
    new Date(now.getTime() - minutes * 60_000 - extraMs);
  const order = (
    minutes: number,
    extra: Partial<{ status: WorkOrderStatus; invoicedAt: Date | null }> = {},
    extraMs = 0,
  ) => ({
    status: WorkOrderStatus.IN_PROGRESS,
    statusChangedAt: ago(minutes, extraMs),
    invoicedAt: null,
    ...extra,
  });

  it('sin límite no alerta y devuelve limitMinutes null', () => {
    expect(computeStatusAlert(order(500), null, now)).toEqual({
      overdue: false,
      minutesInStatus: 500,
      limitMinutes: null,
      overdueMinutes: 0,
    });
    expect(computeStatusAlert(order(500), undefined, now).overdue).toBe(false);
  });

  it('por debajo del límite no alerta', () => {
    const r = computeStatusAlert(order(30), 60, now);
    expect(r).toMatchObject({
      overdue: false,
      limitMinutes: 60,
      overdueMinutes: 0,
    });
  });

  it('justo en el límite no alerta', () => {
    expect(computeStatusAlert(order(60), 60, now).overdue).toBe(false);
  });

  it('1 ms por encima alerta (con 0 minutos de exceso)', () => {
    const r = computeStatusAlert(order(60, {}, 1), 60, now);
    expect(r).toMatchObject({
      overdue: true,
      minutesInStatus: 60,
      overdueMinutes: 0,
    });
  });

  it('un minuto por encima alerta con el exceso', () => {
    const r = computeStatusAlert(order(61), 60, now);
    expect(r).toMatchObject({
      overdue: true,
      minutesInStatus: 61,
      overdueMinutes: 1,
    });
  });

  it('estados finales nunca alertan', () => {
    for (const status of [
      WorkOrderStatus.DELIVERED,
      WorkOrderStatus.CANCELLED,
    ]) {
      const r = computeStatusAlert(order(1000, { status }), 60, now);
      expect(r).toMatchObject({ overdue: false, limitMinutes: null });
    }
    expect(canHaveStatusAlert(WorkOrderStatus.DELIVERED)).toBe(false);
  });

  it('una OT facturada nunca alerta', () => {
    const r = computeStatusAlert(order(1000, { invoicedAt: now }), 60, now);
    expect(r).toMatchObject({ overdue: false, limitMinutes: null });
  });

  it('DONE sí alerta', () => {
    const r = computeStatusAlert(
      order(120, { status: WorkOrderStatus.DONE }),
      60,
      now,
    );
    expect(r.overdue).toBe(true);
    expect(canHaveStatusAlert(WorkOrderStatus.DONE)).toBe(true);
  });

  it('cambio de estado en el futuro no da minutos negativos', () => {
    const r = computeStatusAlert(order(-10), 60, now);
    expect(r.minutesInStatus).toBe(0);
  });
});
