import { AppointmentStatus } from '@prisma/client';
import { DashboardService } from './dashboard.service';

// 7-dic-2026 23:30 UTC = 8-dic 00:30 en Madrid: el "hoy" del taller ya es el 8.
const NOW = new Date('2026-12-07T23:30:00Z');
const row = (extra: Record<string, unknown> = {}) => ({
  id: 'a1',
  title: 'Revisión',
  startAt: new Date('2026-12-07T23:00:00Z'), // 00:00 locales del 8
  endAt: new Date('2026-12-08T00:00:00Z'),
  scheduledDate: new Date('2026-12-08T00:00:00.000Z'),
  status: AppointmentStatus.SCHEDULED,
  customerContactName: null,
  vehiclePlateText: '1234ABC',
  vehicleBrandText: null,
  vehicleModelText: null,
  customer: null,
  vehicle: null,
  ...extra,
});

describe('DashboardService · citas sin hora', () => {
  const originalTz = process.env.TZ;
  beforeAll(() => {
    // Zona del proceso distinta de la del taller: el servicio no debe depender de ella.
    process.env.TZ = 'America/Los_Angeles';
  });
  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });
  beforeEach(() =>
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }),
  );
  afterEach(() => jest.useRealTimers());

  function setup(items: unknown[] = [row()]) {
    const prisma: any = {
      appointment: {
        count: jest.fn().mockResolvedValue(items.length),
        findMany: jest.fn().mockResolvedValue(items),
      },
    };
    const capacity = {
      getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    };
    const service = new DashboardService(prisma, undefined, capacity as any);
    return { prisma, capacity, service: service as any };
  }

  it('hoy: usa el día local del taller (no el del proceso) y admite citas de solo día', async () => {
    const { prisma, capacity, service } = setup();
    const result = await service.getTodayAppointments('t1');
    expect(capacity.getTimeZone).toHaveBeenCalledWith('t1');
    const where = prisma.appointment.findMany.mock.calls[0][0].where;
    // 8-dic en Madrid: de 7-dic 23:00Z a 8-dic 23:00Z.
    expect(where.startAt).toEqual({
      gte: new Date('2026-12-07T23:00:00.000Z'),
      lt: new Date('2026-12-08T23:00:00.000Z'),
    });
    expect(where.tenantId).toBe('t1');
    expect(where.slots).toEqual({
      some: {
        OR: [{ startAt: { not: null } }, { scheduledDate: { not: null } }],
      },
    });
    expect(result.items[0]).toMatchObject({
      id: 'a1',
      scheduledDate: '2026-12-08',
      timing: 'DAY_ONLY',
    });
  });

  it('hoy: no incluye canceladas ni no presentadas', async () => {
    const { prisma, service } = setup();
    await service.getTodayAppointments('t1');
    expect(prisma.appointment.findMany.mock.calls[0][0].where.status).toEqual({
      notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW],
    });
  });

  it('próximas: con hora desde ahora; sin hora desde el día de hoy del taller', async () => {
    const { prisma, service } = setup();
    await service.getUpcomingAppointments('t1');
    const where = prisma.appointment.findMany.mock.calls[0][0].where;
    expect(where.tenantId).toBe('t1');
    expect(where.OR).toEqual([
      { startAt: { gte: expect.any(Date) } },
      { scheduledDate: { gte: new Date('2026-12-08T00:00:00.000Z') } },
    ]);
    expect(where.slots.some.OR).toContainEqual({
      scheduledDate: { not: null },
    });
  });

  it('una cita con hora sale con timing TIMED y scheduledDate nulo (regresión)', async () => {
    const { service } = setup([
      row({ scheduledDate: null, startAt: new Date('2026-12-08T09:00:00Z') }),
    ]);
    const result = await service.getUpcomingAppointments('t1');
    expect(result.items[0]).toMatchObject({
      scheduledDate: null,
      timing: 'TIMED',
    });
  });

  it('capacidad de hoy: la carga usa el total con hora + sin hora', async () => {
    const prisma: any = {};
    const capacity = {
      getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
      getDays: jest.fn().mockResolvedValue({
        days: [
          {
            availableMinutes: 300,
            bookedMinutes: 60,
            dayOnlyMinutes: 120,
            totalMinutes: 180,
            loadPercent: 60,
            lanes: [],
          },
        ],
      }),
    };
    const service = new DashboardService(
      prisma,
      undefined,
      capacity as any,
    ) as any;
    const result = await service.getTodayCapacity('t1');
    expect(capacity.getDays).toHaveBeenCalledWith(
      't1',
      '2026-12-08',
      '2026-12-08',
    );
    expect(result).toMatchObject({
      capacityMinutes: 300,
      bookedMinutes: 180,
      freeMinutes: 120,
      utilizationPercent: 60,
    });
  });
});
