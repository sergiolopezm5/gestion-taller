import {
  AgendaMode,
  BreakPolicy,
  WorkOrderPriority,
  WorkSlotStatus,
} from '@prisma/client';
import { CapacityService } from '../capacity/capacity.service';
import { ShopDayService } from './shop-day.service';

// Lunes 23-nov-2026 en Madrid (UTC+1). Jornada 9-14 y 16-20, un solo puesto.
const DATE = '2026-11-23';
const local = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(
    `${DATE}T${String(h - 1).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`,
  );
};
const SCHEDULE = Object.fromEntries(
  ['1', '2', '3', '4', '5', '6', '7'].map((d) => [
    d,
    [
      { start: '09:00', end: '14:00' },
      { start: '16:00', end: '20:00' },
    ],
  ]),
);

function movable(
  id: string,
  start: string,
  end: string,
  minutes: number,
  priority: WorkOrderPriority,
) {
  return {
    id,
    label: id,
    startAt: local(start),
    endAt: local(end),
    durationMinutes: minutes,
    status: WorkSlotStatus.PLANNED,
    isPinned: false,
    mechanicId: null,
    bayId: null,
    requiresBay: false,
    completedAt: null,
    appointmentId: `apt-${id}`,
    workOrderId: `wo-${id}`,
    workOrder: { priority, promisedAt: null, status: 'PENDING_REPAIR' },
    mechanic: null,
  };
}

describe('ShopDayService.autoPlan', () => {
  beforeEach(() =>
    jest.useFakeTimers({
      now: new Date('2026-11-20T08:00:00Z'),
      doNotFake: ['nextTick', 'setImmediate'],
    }),
  );
  afterEach(() => jest.useRealTimers());

  it('never places a job on top of another one that could not be moved', async () => {
    // A (5 h, normal) ocupa toda la mañana. B (4 h, urgente) está por la tarde.
    // Antes: B pasaba a las 9:00, A no cabía en ningún sitio y se quedaba en su hora → solape.
    const slots = [
      movable('A', '09:00', '14:00', 300, WorkOrderPriority.NORMAL),
      movable('B', '16:00', '20:00', 240, WorkOrderPriority.URGENT),
    ];
    const tx = {
      workSlot: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      appointment: { updateMany: jest.fn() },
    };
    const prisma: any = {
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({
          timeZone: 'Europe/Madrid',
          agendaMode: AgendaMode.CAPACITY,
          parallelCapacity: 1,
          slotMinutes: 15,
          breakPolicy: BreakPolicy.MOVE_TO_NEXT_SPAN,
          weeklySchedule: SCHEDULE,
        }),
      },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      bay: { findMany: jest.fn().mockResolvedValue([]) },
      agendaEvent: { findMany: jest.fn().mockResolvedValue([]) },
      workSlot: {
        findMany: jest.fn().mockImplementation(({ where }) => {
          if (where?.isPinned === false) return Promise.resolve(slots);
          if (where?.id?.in) return Promise.resolve([]);
          const excluded: string[] = where?.id?.notIn ?? [];
          return Promise.resolve(
            slots.filter((slot) => !excluded.includes(slot.id)),
          );
        }),
      },
      $transaction: jest
        .fn()
        .mockImplementation((cb: (client: unknown) => unknown) => cb(tx)),
    };
    const service = new ShopDayService(prisma, new CapacityService(prisma));

    const result = await service.autoPlan('t1', DATE, {
      apply: true,
      includeBacklog: false,
    });

    // B se queda por la tarde y A conserva la mañana: ningún solape.
    expect(result.moves).toEqual([]);
    expect(result.unplaced).toEqual([]);
    expect(tx.workSlot.updateMany).not.toHaveBeenCalled();
  });
});

describe('ShopDayService.getDay on a closed day', () => {
  // Domingo 22-nov-2026: el taller abre de lunes a viernes.
  const WEEKDAYS = Object.fromEntries(
    ['1', '2', '3', '4', '5', '6', '7'].map((d) => [
      d,
      Number(d) <= 5 ? [{ start: '09:00', end: '14:00' }] : [],
    ]),
  );
  const onSiteOrder = {
    id: 'wo-1',
    internalNumber: 'RO-1',
    title: 'Frenos',
    status: 'IN_PROGRESS',
    priority: WorkOrderPriority.NORMAL,
    promisedAt: null,
    checkedInAt: new Date('2026-11-20T09:00:00Z'),
    checkedOutAt: null,
    statusChangedAt: new Date('2026-11-20T09:00:00Z'),
    notes: null,
    estimatedMinutes: 120,
    workedMinutes: 30,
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
    workSlots: [],
  };

  function makeService() {
    const prisma: any = {
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({
          timeZone: 'Europe/Madrid',
          agendaMode: AgendaMode.CAPACITY,
          parallelCapacity: 1,
          slotMinutes: 15,
          breakPolicy: BreakPolicy.MOVE_TO_NEXT_SPAN,
          weeklySchedule: WEEKDAYS,
        }),
      },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      bay: { findMany: jest.fn().mockResolvedValue([]) },
      agendaEvent: { findMany: jest.fn().mockResolvedValue([]) },
      workSlot: { findMany: jest.fn().mockResolvedValue([]) },
      workOrder: {
        findMany: jest
          .fn()
          .mockImplementation(({ where }) =>
            Promise.resolve(
              where?.checkedInAt
                ? [{ id: 'wo-1' }]
                : where?.id?.in?.includes('wo-1')
                  ? [onSiteOrder]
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

  beforeEach(() =>
    jest.useFakeTimers({
      now: new Date('2026-11-22T09:00:00Z'),
      doNotFake: ['nextTick', 'setImmediate'],
    }),
  );
  afterEach(() => jest.useRealTimers());

  it('opens the next open day (Monday) with the cars that are still in the shop', async () => {
    const { service } = makeService();
    const day = await service.getDay('t1', undefined, { anchor: 'work' });
    expect(day).toMatchObject({
      date: '2026-11-23',
      workDate: '2026-11-23',
      isWorkDay: true,
      isToday: false,
      isClosed: false,
    });
    expect(day.vehicles.map((v) => v.workOrderId)).toEqual(['wo-1']);
    expect(day.shopHours).toHaveLength(1);
  });

  it('shows the closed Sunday without the cars of the shop', async () => {
    const { service, prisma } = makeService();
    const day = await service.getDay('t1');
    expect(day).toMatchObject({
      date: '2026-11-22',
      workDate: '2026-11-23',
      isWorkDay: false,
      isToday: true,
      isClosed: true,
    });
    expect(day.vehicles).toEqual([]);
    expect(prisma.workOrder.findMany).not.toHaveBeenCalled();
  });
});

describe('ShopDayService.getDay · datos de la TV', () => {
  const WEEKDAYS = Object.fromEntries(
    ['1', '2', '3', '4', '5', '6', '7'].map((d) => [
      d,
      Number(d) <= 5 ? [{ start: '09:00', end: '14:00' }] : [],
    ]),
  );
  const created = new Date('2026-11-20T08:00:00Z');
  const order = {
    id: 'wo-1',
    internalNumber: 'RO-1',
    title: null,
    status: 'IN_PROGRESS',
    priority: WorkOrderPriority.NORMAL,
    promisedAt: null,
    checkedInAt: created,
    checkedOutAt: null,
    statusChangedAt: created,
    notes: null,
    estimatedMinutes: 90,
    workedMinutes: 0,
    vehiclePlateText: '1234ABC',
    vehicleBrandText: 'Seat',
    vehicleModelText: 'Ibiza',
    customerContactName: null,
    customerContactPhone: null,
    customer: null,
    vehicle: null,
    workOrderServices: [
      {
        id: 's1',
        name: 'Frenos',
        status: 'IN_PROGRESS',
        position: 0,
        estimatedMinutes: 60,
        workedMinutes: 0,
        workSlotId: 'v1',
        createdAt: created,
        labors: [],
      },
      {
        id: 's2',
        name: 'Aceite',
        status: 'DRAFT',
        position: 1,
        estimatedMinutes: 30,
        workedMinutes: 0,
        workSlotId: null,
        createdAt: created,
        labors: [
          {
            status: 'PENDING',
            mechanic: { displayName: 'Luis', email: 'l@x' },
          },
        ],
      },
    ],
    timeEntries: [],
    stagingAssignments: [],
    statusHistory: [],
    inspections: [
      {
        id: 'i1',
        nameSnapshot: 'Pre-ITV',
        status: 'COMPLETED',
        sections: [
          {
            items: [
              { rating: 'URGENT' },
              { rating: 'NEED_ATTENTION' },
              { rating: 'URGENT' },
            ],
          },
        ],
      },
    ],
    _count: { purchaseRequestLines: 0 },
    workSlots: [
      {
        id: 'v1',
        label: 'Frenos',
        startAt: new Date('2026-11-23T10:00:00Z'),
        endAt: new Date('2026-11-23T11:00:00Z'),
        durationMinutes: 60,
        waitingReason: null,
        completedAt: null,
        status: WorkSlotStatus.PLANNED,
        mechanic: { displayName: 'Ana', email: 'a@x' },
      },
    ],
  };
  // Cita de continuación de una OT urgente.
  const arrivalSlot = {
    id: 'arr',
    label: 'Revisión',
    startAt: new Date('2026-11-23T11:00:00Z'),
    endAt: new Date('2026-11-23T12:00:00Z'),
    durationMinutes: 60,
    status: WorkSlotStatus.PLANNED,
    isPinned: true,
    waitingReason: null,
    requiresBay: false,
    notes: null,
    startedAt: null,
    completedAt: null,
    appointmentId: 'apt',
    workOrderId: 'wo-prev',
    mechanicId: null,
    bayId: null,
    mechanic: null,
    bay: null,
    appointment: {
      id: 'apt',
      status: 'SCHEDULED',
      title: 'Revisión',
      notes: null,
      startAt: new Date('2026-11-23T11:00:00Z'),
      customerContactName: null,
      customerContactPhone: null,
      vehiclePlateText: '9999ZZZ',
      workOrderId: 'wo-prev',
      customer: null,
      vehicle: null,
      jobs: [
        { id: 'j1', name: 'Revisión', durationMinutes: 60, workSlotId: null },
      ],
    },
    workOrder: {
      id: 'wo-prev',
      internalNumber: 'RO-9',
      status: 'DONE',
      priority: WorkOrderPriority.URGENT,
      promisedAt: null,
      checkedInAt: null,
      checkedOutAt: null,
      customerContactName: null,
      customerContactPhone: null,
      vehiclePlateText: '9999ZZZ',
      customer: null,
      vehicle: null,
      _count: { workOrderServices: 0 },
    },
    workOrderServices: [],
    appointmentJobs: [],
  };

  beforeEach(() =>
    jest.useFakeTimers({
      now: new Date('2026-11-23T08:30:00Z'),
      doNotFake: ['nextTick', 'setImmediate'],
    }),
  );
  afterEach(() => jest.useRealTimers());

  it('gives each job its mechanic and time, the inspections and the urgency of the arrivals', async () => {
    const prisma: any = {
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({
          timeZone: 'Europe/Madrid',
          agendaMode: AgendaMode.CAPACITY,
          parallelCapacity: 2,
          slotMinutes: 15,
          breakPolicy: BreakPolicy.MOVE_TO_NEXT_SPAN,
          weeklySchedule: WEEKDAYS,
        }),
      },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      bay: { findMany: jest.fn().mockResolvedValue([]) },
      agendaEvent: { findMany: jest.fn().mockResolvedValue([]) },
      workSlot: { findMany: jest.fn().mockResolvedValue([arrivalSlot]) },
      workOrder: {
        findMany: jest
          .fn()
          .mockImplementation(({ where }) =>
            Promise.resolve(
              where?.checkedInAt
                ? [{ id: 'wo-1' }]
                : where?.id?.in?.includes('wo-1')
                  ? [order]
                  : [],
            ),
          ),
      },
    };
    const service = new ShopDayService(prisma, new CapacityService(prisma));
    const day = await service.getDay('t1', undefined, { anchor: 'work' });

    const vehicle = day.vehicles.find((v) => v.workOrderId === 'wo-1')!;
    expect(vehicle.jobs).toEqual([
      expect.objectContaining({
        name: 'Frenos',
        mechanicName: 'Ana',
        state: 'PLANNED',
        plannedAt: new Date('2026-11-23T10:00:00Z'),
      }),
      expect.objectContaining({
        name: 'Aceite',
        mechanicName: 'Luis',
        state: 'UNPLANNED',
        plannedAt: null,
      }),
    ]);
    expect(vehicle.inspections).toEqual([
      {
        id: 'i1',
        name: 'Pre-ITV',
        status: 'COMPLETED',
        urgent: 2,
        attention: 1,
      },
    ]);
    expect(vehicle.urgentInspectionItems).toBe(2);
    expect(vehicle).toMatchObject({
      plate: '1234ABC',
      vehicleLabel: 'Seat Ibiza',
    });
    expect(day.arrivals).toEqual([
      expect.objectContaining({
        appointmentId: 'apt',
        priority: WorkOrderPriority.URGENT,
      }),
    ]);
  });
});
