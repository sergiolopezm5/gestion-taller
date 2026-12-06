import { AgendaMode, BreakPolicy, WorkSlotStatus } from '@prisma/client';
import { CapacityService } from './capacity.service';

const SHIFT = [
  { start: '09:00', end: '14:00' },
  { start: '16:00', end: '20:00' },
]; // 540 min
const EVERY_DAY = Object.fromEntries(
  ['1', '2', '3', '4', '5', '6', '7'].map((d) => [d, SHIFT]),
);
const MONDAY = '2026-12-07';
const day = (date: string) => new Date(`${date}T00:00:00.000Z`);

function fullRow(id: string, minutes: number, date = MONDAY) {
  return {
    id,
    label: id,
    startAt: null,
    endAt: null,
    scheduledDate: day(date),
    durationMinutes: minutes,
    status: WorkSlotStatus.PLANNED,
    isPinned: false,
    waitingReason: null,
    requiresBay: false,
    notes: null,
    startedAt: null,
    completedAt: null,
    appointmentId: 'apt-1',
    workOrderId: null,
    mechanicId: null,
    bayId: null,
    mechanic: null,
    bay: null,
    appointment: null,
    workOrder: null,
    workOrderServices: [],
    appointmentJobs: [],
  };
}

function makeService(rows: Array<ReturnType<typeof fullRow>>) {
  const prisma: any = {
    tenantSettings: {
      findUnique: jest.fn().mockResolvedValue({
        timeZone: 'Europe/Madrid',
        agendaMode: AgendaMode.CAPACITY,
        parallelCapacity: 1,
        slotMinutes: 15,
        breakPolicy: BreakPolicy.MOVE_TO_NEXT_SPAN,
        weeklySchedule: EVERY_DAY,
      }),
    },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    bay: { findMany: jest.fn().mockResolvedValue([]) },
    agendaEvent: { findMany: jest.fn().mockResolvedValue([]) },
    workSlot: {
      findMany: jest.fn().mockImplementation(({ where }: any) => {
        const excluded: string[] = where?.id?.notIn ?? [];
        const visible = rows.filter((r) => !excluded.includes(r.id));
        if (where?.scheduledDate instanceof Date) {
          return Promise.resolve(
            visible.filter(
              (r) =>
                r.scheduledDate.getTime() === where.scheduledDate.getTime(),
            ),
          );
        }
        if (where?.scheduledDate?.gte) {
          return Promise.resolve(
            visible.filter(
              (r) =>
                r.scheduledDate >= where.scheduledDate.gte &&
                r.scheduledDate <= where.scheduledDate.lte,
            ),
          );
        }
        return Promise.resolve([]);
      }),
    },
  };
  return { prisma, service: new CapacityService(prisma) };
}

describe('CapacityService · visitas de solo día (plan del día y bordes)', () => {
  it('getDayPlan: dayOnlyItems con las visitas del día y la carga sobre el total', async () => {
    const { service } = makeService([
      fullRow('a', 120),
      fullRow('b', 60),
      fullRow('otro-dia', 300, '2026-12-08'),
    ]);
    const plan = await service.getDayPlan('t1', { date: MONDAY });
    expect(
      plan.dayOnlyItems.map((item) => [
        item.id,
        item.timing,
        item.scheduledDate,
      ]),
    ).toEqual([
      ['a', 'DAY_ONLY', MONDAY],
      ['b', 'DAY_ONLY', MONDAY],
    ]);
    expect(plan.items).toEqual([]);
    expect(plan.load).toMatchObject({
      availableMinutes: 540,
      bookedMinutes: 0,
      dayOnlyMinutes: 180,
      totalMinutes: 180,
      freeMinutes: 360,
      loadPercent: 33,
    });
  });

  it('getDayPlan: sin citas sin hora la lista es vacía y los minutos 0', async () => {
    const { service } = makeService([]);
    const plan = await service.getDayPlan('t1', { date: MONDAY });
    expect(plan.dayOnlyItems).toEqual([]);
    expect(plan.load).toMatchObject({
      dayOnlyMinutes: 0,
      totalMinutes: 0,
      freeMinutes: 540,
      loadPercent: 0,
    });
  });

  it('getDayPlan: excludeSlotIds saca la visita indicada del plan (edición de esa visita)', async () => {
    const { service } = makeService([fullRow('a', 120), fullRow('b', 60)]);
    const plan = await service.getDayPlan('t1', {
      date: MONDAY,
      excludeSlotIds: ['a'],
    });
    expect(plan.dayOnlyItems.map((item) => item.id)).toEqual(['b']);
    expect(plan.load.dayOnlyMinutes).toBe(60);
  });

  it('justo al límite (540 de 540) no está sobrecargado; 1 minuto más sí', async () => {
    const exact = makeService([fullRow('a', 540)]);
    const { days: exactDays } = await exact.service.getDays(
      't1',
      MONDAY,
      MONDAY,
    );
    expect(exactDays[0]).toMatchObject({
      totalMinutes: 540,
      loadPercent: 100,
      overbooked: false,
    });
    const over = makeService([fullRow('a', 541)]);
    const { days: overDays } = await over.service.getDays('t1', MONDAY, MONDAY);
    expect(overDays[0]).toMatchObject({
      totalMinutes: 541,
      loadPercent: 100,
      overbooked: true,
    });
  });

  it('un rango de varios días reparte los minutos sin hora en su día', async () => {
    const { service } = makeService([
      fullRow('a', 120),
      fullRow('b', 60, '2026-12-09'),
    ]);
    const { days } = await service.getDays('t1', MONDAY, '2026-12-09');
    expect(days.map((d) => [d.date, d.dayOnlyMinutes])).toEqual([
      [MONDAY, 120],
      ['2026-12-08', 0],
      ['2026-12-09', 60],
    ]);
  });

  it('solo cuenta las PLANNED y filtra por tenant en la consulta', async () => {
    const { service, prisma } = makeService([fullRow('a', 120)]);
    await service.getDays('tenant-x', MONDAY, MONDAY);
    const dayOnlyCall = prisma.workSlot.findMany.mock.calls
      .map(([a]: any[]) => a.where)
      .find((w: any) => w.scheduledDate);
    expect(dayOnlyCall).toMatchObject({
      tenantId: 'tenant-x',
      status: WorkSlotStatus.PLANNED,
      startAt: null,
    });
  });

  it('checkDayOnly: dos visitas del mismo día en la misma petición se suman entre sí', async () => {
    const { service } = makeService([]);
    const { items } = await service.checkDayOnly('t1', [
      { key: 'x', date: MONDAY, durationMinutes: 300 },
      { key: 'y', date: MONDAY, durationMinutes: 300 },
    ]);
    expect(items.map((i) => i.conflicts.map((c) => c.code))).toEqual([
      ['DAY_OVERLOADED'],
      ['DAY_OVERLOADED'],
    ]);
  });

  it('checkDayOnly: sin visitas devuelve lista vacía sin consultar nada', async () => {
    const { service, prisma } = makeService([]);
    await expect(service.checkDayOnly('t1', [])).resolves.toEqual({
      items: [],
    });
    expect(prisma.workSlot.findMany).not.toHaveBeenCalled();
  });
});
