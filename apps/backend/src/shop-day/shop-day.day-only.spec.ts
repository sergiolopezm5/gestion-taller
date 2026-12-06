import {
  AgendaMode,
  BreakPolicy,
  WorkOrderPriority,
  WorkSlotStatus,
} from '@prisma/client';
import { CapacityService } from '../capacity/capacity.service';
import { ShopDayService } from './shop-day.service';

// Lunes 7-dic-2026, 09:30 en Madrid (UTC+1). Jornada 9-14 (300 min).
const DATE = '2026-12-07';
const NOW = new Date('2026-12-07T08:30:00Z');
const day = (date: string) => new Date(`${date}T00:00:00.000Z`);
const WEEKDAYS = Object.fromEntries(
  ['1', '2', '3', '4', '5', '6', '7'].map((d) => [
    d,
    Number(d) <= 5 ? [{ start: '09:00', end: '14:00' }] : [],
  ]),
);
const CREATED = new Date('2026-12-01T08:00:00Z');

function dayOnlySlot(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    label: 'Revisión',
    startAt: null,
    endAt: null,
    scheduledDate: day(DATE),
    durationMinutes: 120,
    status: WorkSlotStatus.PLANNED,
    isPinned: false,
    waitingReason: null,
    requiresBay: false,
    notes: 'nota interna',
    startedAt: null,
    completedAt: null,
    appointmentId: `apt-${id}`,
    workOrderId: null,
    mechanicId: 'm1',
    bayId: null,
    mechanic: {
      id: 'm1',
      displayName: 'Ana',
      email: 'a@x',
      calendarColor: null,
    },
    bay: null,
    appointment: {
      id: `apt-${id}`,
      status: 'SCHEDULED',
      title: 'Revisión',
      notes: 'nota de la cita',
      startAt: new Date('2026-12-06T23:00:00Z'),
      scheduledDate: day(DATE),
      customerContactName: null,
      customerContactPhone: null,
      vehiclePlateText: '1234ABC',
      workOrderId: null,
      customer: { id: 'c1', name: 'Pepe', phone: '600000000' },
      vehicle: null,
      jobs: [
        { id: 'j1', name: 'Revisión', durationMinutes: 120, workSlotId: null },
      ],
    },
    workOrder: null,
    workOrderServices: [],
    appointmentJobs: [],
    ...extra,
  };
}

function settings() {
  return {
    timeZone: 'Europe/Madrid',
    agendaMode: AgendaMode.CAPACITY,
    parallelCapacity: 1,
    slotMinutes: 15,
    breakPolicy: BreakPolicy.MOVE_TO_NEXT_SPAN,
    weeklySchedule: WEEKDAYS,
  };
}

/** `workSlot.findMany` distingue sus consultas por la forma del filtro. */
function slotFinder(rows: { dayOnly?: any[]; timed?: any[] }) {
  return jest.fn().mockImplementation(({ where }: any) => {
    if (where?.scheduledDate instanceof Date) {
      // getDay: llegadas sin hora del día pedido.
      return Promise.resolve(
        (rows.dayOnly ?? []).filter(
          (r) => r.scheduledDate.getTime() === where.scheduledDate.getTime(),
        ),
      );
    }
    if (where?.scheduledDate?.gte) {
      // Contexto de capacidad: solo lo que cae en su rango.
      return Promise.resolve(
        (rows.dayOnly ?? [])
          .filter(
            (r) =>
              r.scheduledDate >= where.scheduledDate.gte &&
              r.scheduledDate <= where.scheduledDate.lte,
          )
          .map((r) => ({ ...r, scheduledDate: r.scheduledDate })),
      );
    }
    return Promise.resolve(rows.timed ?? []);
  });
}

describe('ShopDayService.getDay · citas sin hora', () => {
  beforeEach(() =>
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }),
  );
  afterEach(() => jest.useRealTimers());

  function build(rows: { dayOnly?: any[]; timed?: any[] }, orders: any[] = []) {
    const prisma: any = {
      tenantSettings: { findUnique: jest.fn().mockResolvedValue(settings()) },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      bay: { findMany: jest.fn().mockResolvedValue([]) },
      agendaEvent: { findMany: jest.fn().mockResolvedValue([]) },
      workSlot: { findMany: slotFinder(rows) },
      workOrder: {
        findMany: jest
          .fn()
          .mockImplementation(({ where }: any) =>
            Promise.resolve(
              where?.checkedInAt
                ? orders.map((o) => ({ id: o.id }))
                : where?.id?.in
                  ? orders
                  : [],
            ),
          ),
      },
    };
    return {
      prisma,
      service: new ShopDayService(prisma, new CapacityService(prisma)),
    };
  }

  it('sin citas sin hora: arrivalsWithoutTime vacío y KPI sin minutos sin hora', async () => {
    const { service } = build({});
    const result = await service.getDay('t1', DATE);
    expect(result.arrivalsWithoutTime).toEqual([]);
    expect(result.kpis).toMatchObject({
      arrivalsPending: 0,
      dayOnlyMinutes: 0,
      bookedMinutes: 0,
      availableMinutes: 300,
    });
  });

  it('lista las llegadas sin hora aparte de las que tienen hora, con duración, mecánico y día', async () => {
    const { service } = build({ dayOnly: [dayOnlySlot('d1')] });
    const result = await service.getDay('t1', DATE);
    expect(result.arrivals).toEqual([]);
    expect(result.arrivalsWithoutTime).toEqual([
      expect.objectContaining({
        appointmentId: 'apt-d1',
        scheduledDate: DATE,
        timing: 'DAY_ONLY',
        durationMinutes: 120,
        mechanicName: 'Ana',
        plate: '1234ABC',
        customerName: 'Pepe',
        isLate: false,
        startAt: null,
      }),
    ]);
  });

  it('agrupa por cita: dos visitas sin hora de la misma cita son una llegada con la suma de minutos', async () => {
    const second = dayOnlySlot('d2', {
      appointmentId: 'apt-d1',
      durationMinutes: 60,
      appointment: dayOnlySlot('d1').appointment,
    });
    const { service } = build({ dayOnly: [dayOnlySlot('d1'), second] });
    const result = await service.getDay('t1', DATE);
    expect(result.arrivalsWithoutTime).toHaveLength(1);
    expect(result.arrivalsWithoutTime[0]).toMatchObject({
      durationMinutes: 180,
      slotIds: ['d1', 'd2'],
    });
    // Pero cada visita suma sus minutos al día.
    expect(result.kpis.dayOnlyMinutes).toBe(180);
  });

  it('KPI: bookedMinutes es el total (con hora + sin hora), dayOnlyMinutes los sin hora y loadPercent sobre el total', async () => {
    const { service } = build({ dayOnly: [dayOnlySlot('d1')] });
    const { kpis } = await service.getDay('t1', DATE);
    expect(kpis).toMatchObject({
      availableMinutes: 300,
      bookedMinutes: 120,
      dayOnlyMinutes: 120,
      loadPercent: 40,
      arrivalsPending: 1,
    });
  });

  it('una cita ya recibida, anulada o de otro día no aparece en las llegadas sin hora', async () => {
    const received = dayOnlySlot('r1');
    (received.appointment as any).status = 'COMPLETED';
    const { service, prisma } = build({ dayOnly: [received] });
    const result = await service.getDay('t1', DATE);
    expect(result.arrivalsWithoutTime).toEqual([]);
    // La consulta va filtrada por tenant, por PLANNED y por el día pedido.
    const dayOnlyCall = prisma.workSlot.findMany.mock.calls.find(
      ([a]: any[]) => a.where.scheduledDate instanceof Date,
    )[0];
    expect(dayOnlyCall.where).toMatchObject({
      tenantId: 't1',
      status: WorkSlotStatus.PLANNED,
      startAt: null,
      scheduledDate: day(DATE),
    });
  });

  it('otro día: no cuenta las sin hora de hoy', async () => {
    const { service } = build({ dayOnly: [dayOnlySlot('d1')] });
    const result = await service.getDay('t1', '2026-12-08');
    expect(result.arrivalsWithoutTime).toEqual([]);
    expect(result.kpis.dayOnlyMinutes).toBe(0);
  });

  it('unscheduledSlots no cuenta las visitas de solo día pero sí las que no tienen fecha', async () => {
    const order = {
      id: 'wo-1',
      internalNumber: 'RO-1',
      title: 'Frenos',
      status: 'IN_PROGRESS',
      priority: WorkOrderPriority.NORMAL,
      promisedAt: null,
      checkedInAt: CREATED,
      checkedOutAt: null,
      statusChangedAt: CREATED,
      notes: null,
      estimatedMinutes: 120,
      workedMinutes: 0,
      vehiclePlateText: '1234ABC',
      customerContactName: null,
      customerContactPhone: null,
      customer: null,
      vehicle: null,
      workOrderServices: [],
      timeEntries: [],
      stagingAssignments: [],
      statusHistory: [],
      inspections: [],
      _count: { purchaseRequestLines: 0 },
      workSlots: [
        {
          id: 'solo-dia',
          label: 'A',
          startAt: null,
          endAt: null,
          scheduledDate: day('2026-12-09'),
          durationMinutes: 60,
          waitingReason: null,
          completedAt: null,
          status: WorkSlotStatus.PLANNED,
          mechanic: null,
        },
        {
          id: 'sin-fecha',
          label: 'B',
          startAt: null,
          endAt: null,
          scheduledDate: null,
          durationMinutes: 60,
          waitingReason: null,
          completedAt: null,
          status: WorkSlotStatus.UNSCHEDULED,
          mechanic: null,
        },
      ],
    };
    const { service } = build({}, [order]);
    const result = await service.getDay('t1', DATE);
    expect(
      result.vehicles.find((v) => v.workOrderId === 'wo-1')!.unscheduledSlots,
    ).toBe(1);
  });
});

describe('ShopDayService.autoPlan · citas sin hora', () => {
  beforeEach(() =>
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }),
  );
  afterEach(() => jest.useRealTimers());

  it('no recoge ni mueve las visitas de solo día, ni con includeBacklog', async () => {
    const dayOnly = dayOnlySlot('d1', { isPinned: false });
    const tx = {
      workSlot: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      appointment: { updateMany: jest.fn() },
    };
    const prisma: any = {
      tenantSettings: { findUnique: jest.fn().mockResolvedValue(settings()) },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      bay: { findMany: jest.fn().mockResolvedValue([]) },
      agendaEvent: { findMany: jest.fn().mockResolvedValue([]) },
      workSlot: {
        // Simula los filtros reales: solo devuelve la visita si el filtro la dejaría pasar.
        findMany: jest.fn().mockImplementation(({ where }: any) => {
          if (where?.scheduledDate?.gte) return Promise.resolve([dayOnly]); // contexto de capacidad
          const startFilter = where?.startAt;
          const passesStart =
            startFilter === undefined ||
            (startFilter &&
              typeof startFilter === 'object' &&
              !startFilter.gte &&
              !startFilter.lt);
          const statusMatches =
            where?.status === undefined || where.status === dayOnly.status;
          return Promise.resolve(passesStart && statusMatches ? [dayOnly] : []);
        }),
      },
      $transaction: jest
        .fn()
        .mockImplementation((cb: (c: unknown) => unknown) => cb(tx)),
    };
    const service = new ShopDayService(prisma, new CapacityService(prisma));

    const result = await service.autoPlan('t1', DATE, {
      apply: true,
      includeBacklog: true,
    });

    expect(result).toEqual({ applied: false, moves: [], unplaced: [] });
    expect(tx.workSlot.updateMany).not.toHaveBeenCalled();
    // Los candidatos: con hora dentro del día, y pendientes sin fecha (UNSCHEDULED), nunca PLANNED sin hora.
    const wheres = prisma.workSlot.findMany.mock.calls.map(
      ([a]: any[]) => a.where,
    );
    const movableWhere = wheres.find((w: any) => w.isPinned === false);
    expect(movableWhere.startAt).toEqual({
      gte: expect.any(Date),
      lt: expect.any(Date),
    });
    const backlogWhere = wheres.find(
      (w: any) =>
        w.status === WorkSlotStatus.UNSCHEDULED && w.waitingReason === null,
    );
    expect(backlogWhere).toBeDefined();
  });

  it('el día sin hora no resta capacidad al colocar: un trabajo cabe aunque haya minutos sin hora', async () => {
    // Una visita con hora que sí se puede mover; los minutos sin hora no son un hueco ocupado.
    const timed = {
      id: 'T',
      label: 'T',
      startAt: new Date('2026-12-07T12:00:00Z'),
      endAt: new Date('2026-12-07T13:00:00Z'),
      durationMinutes: 60,
      status: WorkSlotStatus.PLANNED,
      isPinned: false,
      mechanicId: null,
      bayId: null,
      requiresBay: false,
      completedAt: null,
      appointmentId: 'apt-T',
      workOrderId: 'wo-T',
      workOrder: {
        priority: WorkOrderPriority.URGENT,
        promisedAt: null,
        status: 'PENDING_REPAIR',
      },
      mechanic: null,
    };
    const dayOnly = dayOnlySlot('d1', { durationMinutes: 240 });
    const tx = {
      workSlot: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      appointment: { updateMany: jest.fn() },
    };
    const prisma: any = {
      tenantSettings: { findUnique: jest.fn().mockResolvedValue(settings()) },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      bay: { findMany: jest.fn().mockResolvedValue([]) },
      agendaEvent: { findMany: jest.fn().mockResolvedValue([]) },
      workSlot: {
        findMany: jest.fn().mockImplementation(({ where }: any) => {
          if (where?.scheduledDate?.gte) return Promise.resolve([dayOnly]);
          if (where?.isPinned === false) return Promise.resolve([timed]);
          if (where?.id?.in) return Promise.resolve([]);
          const excluded: string[] = where?.id?.notIn ?? [];
          return Promise.resolve(
            [timed].filter((s) => !excluded.includes(s.id)),
          );
        }),
      },
      $transaction: jest
        .fn()
        .mockImplementation((cb: (c: unknown) => unknown) => cb(tx)),
    };
    const service = new ShopDayService(prisma, new CapacityService(prisma));
    const result = await service.autoPlan('t1', DATE, {
      apply: false,
      includeBacklog: false,
    });
    expect(result.unplaced).toEqual([]);
    // Nunca se propone mover la visita de solo día.
    expect(result.moves.map((m) => m.slotId)).not.toContain('d1');
  });
});
