import {
  AppointmentStatus,
  WorkOrderPriority,
  WorkOrderStatus,
  WorkSlotStatus,
} from '@prisma/client';
import { ShopDayOrganizerService } from './organizer.service';

// Lunes 23-nov-2026, 11:00 en Madrid.
const NOW = new Date('2026-11-23T10:00:00Z');
const CREATED = new Date('2026-11-01T08:00:00Z');
const day = (date: string) => new Date(`${date}T00:00:00.000Z`);

function appointment(id: string) {
  return {
    id,
    title: 'Revisión',
    status: AppointmentStatus.SCHEDULED,
    createdAt: CREATED,
    vehiclePlateText: `P-${id}`,
    vehicleBrandText: null,
    vehicleModelText: null,
    customerContactName: null,
    customer: null,
    vehicle: null,
    jobs: [
      {
        id: `job-${id}`,
        name: 'Revisión',
        position: 0,
        durationMinutes: 60,
        workSlotId: null,
        createdAt: CREATED,
      },
    ],
  };
}

function dayOnlyVisit(
  id: string,
  date: string,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    label: id,
    startAt: null,
    endAt: null,
    scheduledDate: day(date),
    durationMinutes: 60,
    status: WorkSlotStatus.PLANNED,
    isPinned: false,
    waitingReason: null,
    requiresBay: false,
    notes: null,
    startedAt: null,
    completedAt: null,
    appointmentId: null,
    workOrderId: null,
    mechanic: null,
    bay: null,
    appointment: null,
    workOrder: null,
    workOrderServices: [],
    appointmentJobs: [],
    ...extra,
  };
}

function order(id: string, serviceSlot: string) {
  return {
    id,
    internalNumber: `RO-${id}`,
    title: null,
    status: WorkOrderStatus.PENDING_REPAIR,
    priority: WorkOrderPriority.NORMAL,
    promisedAt: null,
    checkedInAt: new Date('2026-11-20T08:00:00Z'),
    checkedOutAt: null,
    estimatedMinutes: 0,
    workedMinutes: 0,
    createdAt: CREATED,
    vehiclePlateText: `PLATE-${id}`,
    customerContactName: null,
    customer: null,
    vehicle: null,
    workOrderServices: [
      {
        id: `s-${id}`,
        name: 'Frenos',
        status: 'DRAFT',
        position: 0,
        estimatedMinutes: 60,
        workedMinutes: 0,
        workSlotId: serviceSlot,
        createdAt: CREATED,
        labors: [],
      },
    ],
    timeEntries: [],
  };
}

describe('ShopDayOrganizerService · citas sin hora', () => {
  beforeEach(() =>
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }),
  );
  afterEach(() => jest.useRealTimers());

  function makeService() {
    const visits = [
      dayOnlyVisit('v-hoy', '2026-11-23', { appointmentId: 'hoy' }),
      dayOnlyVisit('v-futura', '2026-11-25', { appointmentId: 'futura' }),
      dayOnlyVisit('v-pasada', '2026-11-20', { appointmentId: 'pasada' }),
      dayOnlyVisit('v-ot-pasada', '2026-11-20', { workOrderId: 'ot-pasada' }),
      dayOnlyVisit('v-ot-futura', '2026-11-26', { workOrderId: 'ot-futura' }),
    ];
    const appointments = [
      appointment('hoy'),
      appointment('futura'),
      appointment('pasada'),
    ];
    const prisma: any = {
      workOrder: {
        findMany: jest
          .fn()
          .mockImplementation(({ where }: any) =>
            Promise.resolve(
              where.checkedInAt
                ? [
                    order('ot-pasada', 'v-ot-pasada'),
                    order('ot-futura', 'v-ot-futura'),
                  ]
                : [],
            ),
          ),
      },
      appointment: {
        findMany: jest.fn().mockResolvedValue(appointments),
      },
      workSlot: {
        findMany: jest.fn().mockResolvedValue(visits),
      },
    };
    const capacity = {
      getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    };
    return {
      prisma,
      service: new ShopDayOrganizerService(prisma, capacity as any),
    };
  }

  it('una cita sin hora de hoy o de un día futuro no es pendiente de organizar', async () => {
    const { service } = makeService();
    const result = await service.organizer('t1');
    const ids = result.undated.map((card) => card.owner.id);
    expect(ids).not.toContain('hoy');
    expect(ids).not.toContain('futura');
  });

  it('una cita sin hora de un día pasado cuenta como que no vino (MISSED) y sale la primera', async () => {
    const { service } = makeService();
    const result = await service.organizer('t1');
    expect(result.undated[0].owner.id).toBe('pasada');
    expect(result.undated[0]).toMatchObject({ missedAt: day('2026-11-20') });
    expect(result.undated[0].jobs[0]).toMatchObject({ state: 'MISSED' });
  });

  it('una cita sin hora de hoy es PLANNED y no ofrece moverla como si fuera backlog', async () => {
    const { service } = makeService();
    const result = await service.organizer('t1');
    expect(
      result.undated.find((card) => card.owner.id === 'hoy'),
    ).toBeUndefined();
    // Y no aparece en ningún otro bloque con estado de pendiente.
    const all = [...result.onSite, ...result.undated].flatMap(
      (card) => card.jobs,
    );
    expect(all.filter((job) => job.key === 'job-hoy')).toEqual([]);
  });

  it('un trabajo de una OT con visita sin hora: futura = PLANNED, pasada = MISSED', async () => {
    const { service } = makeService();
    const result = await service.organizer('t1');
    const byId = Object.fromEntries(
      result.onSite.map((card) => [card.owner.id, card]),
    );
    expect(byId['ot-futura'].jobs.map((job) => job.state)).toEqual(['PLANNED']);
    expect(byId['ot-pasada'].jobs.map((job) => job.state)).toEqual(['MISSED']);
  });

  it('la consulta de visitas va filtrada por tenant', async () => {
    const { service, prisma } = makeService();
    await service.organizer('t1');
    expect(prisma.workSlot.findMany.mock.calls[0][0].where).toMatchObject({
      tenantId: 't1',
    });
    expect(prisma.appointment.findMany.mock.calls[0][0].where).toMatchObject({
      tenantId: 't1',
    });
  });
});
