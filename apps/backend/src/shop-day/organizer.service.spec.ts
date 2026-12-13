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

function order(id: string, overrides: Record<string, unknown> = {}) {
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
    workOrderServices: [],
    timeEntries: [],
    ...overrides,
  };
}

function service(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: id,
    status: 'DRAFT',
    position: 0,
    estimatedMinutes: 60,
    workedMinutes: 0,
    workSlotId: null,
    createdAt: CREATED,
    labors: [],
    ...overrides,
  };
}

function slotRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    label: id,
    startAt: new Date('2026-11-23T12:00:00Z'),
    endAt: new Date('2026-11-23T13:00:00Z'),
    durationMinutes: 60,
    status: WorkSlotStatus.PLANNED,
    isPinned: true,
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
    ...overrides,
  };
}

describe('ShopDayOrganizerService', () => {
  beforeEach(() =>
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }),
  );
  afterEach(() => jest.useRealTimers());

  function makeService() {
    const onSite = [
      order('sin-tiempo'),
      order('con-servicios', {
        priority: WorkOrderPriority.URGENT,
        workOrderServices: [
          service('aceite', { workSlotId: 'hoy' }),
          service('frenos', { position: 1 }),
        ],
      }),
      order('bloqueada', {
        status: WorkOrderStatus.WAITING_PARTS,
        estimatedMinutes: 120,
        vehicleBrandText: 'Seat',
        vehicleModelText: 'Ibiza',
      }),
    ];
    const prisma: any = {
      workOrder: {
        findMany: jest
          .fn()
          .mockImplementation(({ where }) =>
            Promise.resolve(where.checkedInAt ? onSite : []),
          ),
      },
      appointment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'no-vino',
            title: 'Revisión',
            status: AppointmentStatus.SCHEDULED,
            createdAt: CREATED,
            vehiclePlateText: '9999ZZZ',
            vehicleBrandText: 'Ford',
            vehicleModelText: null,
            customerContactName: null,
            customer: null,
            vehicle: null,
            jobs: [
              {
                id: 'j1',
                name: 'Revisión',
                position: 0,
                durationMinutes: 60,
                workSlotId: null,
                createdAt: CREATED,
              },
            ],
          },
          {
            // Un trabajo y dos visitas generales: la del miércoles y otra sin fecha.
            id: 'con-extra',
            title: 'Revisión',
            status: AppointmentStatus.SCHEDULED,
            createdAt: CREATED,
            vehiclePlateText: '7777XXX',
            customerContactName: null,
            customer: null,
            vehicle: null,
            jobs: [
              {
                id: 'j3',
                name: 'Revisión',
                position: 0,
                durationMinutes: 75,
                workSlotId: null,
                createdAt: CREATED,
              },
            ],
          },
          {
            id: 'futura',
            title: 'Aceite',
            status: AppointmentStatus.SCHEDULED,
            createdAt: CREATED,
            vehiclePlateText: '8888YYY',
            customerContactName: null,
            customer: null,
            vehicle: null,
            jobs: [
              {
                id: 'j2',
                name: 'Aceite',
                position: 0,
                durationMinutes: 60,
                workSlotId: null,
                createdAt: CREATED,
              },
            ],
          },
        ]),
      },
      workSlot: {
        findMany: jest.fn().mockResolvedValue([
          slotRow('hoy', { workOrderId: 'con-servicios' }),
          slotRow('viernes', {
            appointmentId: 'no-vino',
            startAt: new Date('2026-11-20T08:00:00Z'),
            endAt: new Date('2026-11-20T09:00:00Z'),
          }),
          slotRow('miercoles', {
            appointmentId: 'con-extra',
            startAt: new Date('2026-11-25T08:00:00Z'),
            endAt: new Date('2026-11-25T09:15:00Z'),
          }),
          slotRow('extra-sin-fecha', {
            appointmentId: 'con-extra',
            label: 'Reparación',
            status: WorkSlotStatus.UNSCHEDULED,
            startAt: null,
            endAt: null,
            durationMinutes: 120,
          }),
          slotRow('jueves-que-viene', {
            appointmentId: 'futura',
            startAt: new Date('2026-11-26T08:00:00Z'),
            endAt: new Date('2026-11-26T09:00:00Z'),
          }),
        ]),
      },
    };
    const capacity = {
      getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    };
    return new ShopDayOrganizerService(prisma, capacity as any);
  }

  it('lists every car in the shop with the state of each job', async () => {
    const result = await makeService().organizer('t1');
    const byId = Object.fromEntries(
      result.onSite.map((card) => [card.owner.id, card]),
    );

    expect(result.onSite[0].owner.id).toBe('con-servicios'); // urgente primero
    expect(
      byId['con-servicios'].jobs.map((job) => [job.key, job.state]),
    ).toEqual([
      ['aceite', 'PLANNED'],
      ['frenos', 'UNPLANNED'],
    ]);
    expect(byId['con-servicios'].whole).toMatchObject({
      kind: 'CREATE',
      jobIds: ['frenos'],
      durationMinutes: 60,
    });

    // Sin servicios ni tiempo: la OT entera, hay que preguntar el tiempo.
    expect(byId['sin-tiempo'].jobs).toEqual([
      expect.objectContaining({
        key: 'whole',
        state: 'UNPLANNED',
        remainingMinutes: null,
      }),
    ]);
    expect(byId['sin-tiempo'].whole).toMatchObject({
      kind: 'CREATE',
      jobIds: [],
      durationMinutes: null,
    });

    // Esperando piezas: se ve, pero no se planifica.
    expect(byId['bloqueada']).toMatchObject({
      blockedStatus: WorkOrderStatus.WAITING_PARTS,
      whole: null,
    });
  });

  it('shows the appointments whose car did not come, but not the ones still to come', async () => {
    const result = await makeService().organizer('t1');
    expect(result.undated.map((card) => card.owner.id)).toEqual([
      'no-vino',
      'con-extra',
    ]);
    expect(result.undated[0]).toMatchObject({
      missedAt: new Date('2026-11-20T08:00:00Z'),
      whole: { kind: 'MOVE', slotId: 'viernes' },
    });
  });

  it('uses the temporary brand and model as the vehicle label when there is no registered vehicle', async () => {
    const result = await makeService().organizer('t1');
    const byId = Object.fromEntries(
      result.onSite.map((card) => [card.owner.id, card]),
    );
    expect(byId['bloqueada']).toMatchObject({
      plate: 'PLATE-bloqueada',
      vehicleLabel: 'Seat Ibiza',
    });
    expect(byId['sin-tiempo'].vehicleLabel).toBeNull();
    expect(
      result.undated.find((card) => card.owner.id === 'no-vino'),
    ).toMatchObject({
      plate: '9999ZZZ',
      vehicleLabel: 'Ford',
    });
  });

  it('shows an extra visit that covers no job, so it can be planned', async () => {
    const result = await makeService().organizer('t1');
    const card = result.undated.find((item) => item.owner.id === 'con-extra')!;
    expect(card.jobs.map((line) => [line.kind, line.key, line.state])).toEqual([
      ['JOB', 'j3', 'PLANNED'],
      ['VISIT', 'visit:extra-sin-fecha', 'UNSCHEDULED'],
    ]);
    expect(card.jobs[1]).toMatchObject({
      name: 'Reparación',
      remainingMinutes: 120,
      action: { kind: 'MOVE', slotId: 'extra-sin-fecha', durationMinutes: 120 },
    });
    expect(card.allPlanned).toBe(false);
  });
});
