import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, WorkSlotStatus } from '@prisma/client';
import { WorkSlotsService } from '../work-slots/work-slots.service';
import { AppointmentsService } from './appointments.service';

const MECHANIC = '3f1c1f0e-8f5e-4d55-9a4f-0d3b0b7a1111';
const BAY = '3f1c1f0e-8f5e-4d55-9a4f-0d3b0b7a2222';
const day = (date: string) => new Date(`${date}T00:00:00.000Z`);
// 7-dic-2026, 00:00 en Madrid (UTC+1) = 6-dic 23:00 UTC.
const MIDNIGHT_MADRID = new Date('2026-12-06T23:00:00.000Z');

function baseDto(extra: Record<string, unknown> = {}) {
  return {
    vehiclePlateText: '1234ABC',
    jobs: [
      { name: 'Diagnosis', durationMinutes: 30 },
      { name: 'Cambio aceite', durationMinutes: 45 },
    ],
    ...extra,
  } as any;
}

/** Servicio de citas con `WorkSlotsService` real: solo se simula Prisma y la capacidad. */
function realSetup() {
  const prisma: any = {
    $transaction: jest.fn(),
    appointment: {
      create: jest.fn().mockResolvedValue({ id: 'apt-1' }),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    appointmentJob: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn(),
    },
    customer: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
    vehicle: {
      findFirst: jest.fn().mockResolvedValue({ id: 'v1', customerId: 'c1' }),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: MECHANIC }) },
    bay: { findFirst: jest.fn().mockResolvedValue({ id: BAY }) },
    tenantSettings: {
      findUnique: jest.fn().mockResolvedValue({ timeZone: 'Europe/Madrid' }),
    },
    workSlot: {
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: 'slot-new', ...data }),
        ),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) =>
    cb(prisma),
  );
  const capacity = {
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    computeEnd: jest
      .fn()
      .mockImplementation((_t, start: Date, minutes: number) =>
        Promise.resolve(new Date(start.getTime() + minutes * 60_000)),
      ),
    suggest: jest.fn().mockResolvedValue({ suggestions: [] }),
    checkDayOnly: jest.fn().mockResolvedValue({ items: [] }),
    checkPlacements: jest.fn().mockResolvedValue({ items: [] }),
  };
  const workSlots = new WorkSlotsService(
    prisma,
    capacity as any,
    { registerHook: jest.fn() } as any,
    { recalculateForWorkOrder: jest.fn() } as any,
  );
  jest.spyOn(workSlots, 'conflictsFor').mockResolvedValue(new Map());
  const service = new AppointmentsService(
    prisma,
    {
      createFromAppointmentPartial: jest.fn(),
      assignFreeShelf: jest.fn(),
    } as any,
    { recalculateForWorkOrder: jest.fn() } as any,
    workSlots,
    capacity as any,
  );
  jest.spyOn(service, 'get').mockResolvedValue({ id: 'apt-1' } as any);
  return { prisma, capacity, workSlots, service };
}

/** Servicio de citas con `WorkSlotsService` simulado (como appointments.service.spec). */
function mockedSetup() {
  const prisma: any = {
    $transaction: jest.fn(),
    appointment: {
      create: jest.fn().mockResolvedValue({ id: 'apt-1' }),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    appointmentJob: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    customer: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
    vehicle: {
      findFirst: jest.fn().mockResolvedValue({ id: 'v1', customerId: 'c1' }),
    },
    workOrder: { findFirst: jest.fn(), updateMany: jest.fn() },
    workOrderService: { createMany: jest.fn() },
    tenantSettings: {
      findUnique: jest.fn().mockResolvedValue({ timeZone: 'Europe/Madrid' }),
    },
    workSlot: {
      updateMany: jest.fn(),
      count: jest.fn().mockResolvedValue(1),
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: 'slot-new', ...data }),
        ),
      update: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) =>
    cb(prisma),
  );
  const workOrders = {
    createFromAppointmentPartial: jest.fn().mockResolvedValue({ id: 'wo-1' }),
    assignFreeShelf: jest.fn().mockResolvedValue(null),
  };
  const workSlots = {
    createInTx: jest.fn().mockImplementation((_tx, _t, _u, input) =>
      Promise.resolve({
        id: `slot-${input.label}`,
        startAt: input.startAt ? new Date(input.startAt) : null,
        endAt: null,
        scheduledDate: input.scheduledDate ? day(input.scheduledDate) : null,
      }),
    ),
    syncAppointmentWindow: jest.fn(),
    syncOwnerSlots: jest.fn().mockResolvedValue(['s1']),
    conflictsFor: jest.fn().mockResolvedValue(new Map()),
  };
  const capacity = {
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    computeEnd: jest.fn(),
  };
  const service = new AppointmentsService(
    prisma,
    workOrders as any,
    { recalculateForWorkOrder: jest.fn() } as any,
    workSlots as any,
    capacity as any,
  );
  jest.spyOn(service, 'get').mockResolvedValue({ id: 'apt-1' } as any);
  return { prisma, workOrders, workSlots, service };
}

describe('AppointmentsService · cita de día sin hora', () => {
  describe('crear', () => {
    it('por scheduledDate raíz: una visita PLANNED sin hora con el día y la duración total', async () => {
      const { service, workSlots } = mockedSetup();
      await service.create(
        't1',
        'u1',
        baseDto({ scheduledDate: '2026-12-07' }),
      );
      expect(workSlots.createInTx).toHaveBeenCalledTimes(1);
      expect(workSlots.createInTx.mock.calls[0][3]).toMatchObject({
        durationMinutes: 75,
        startAt: null,
        scheduledDate: '2026-12-07',
        appointmentId: 'apt-1',
      });
      expect(workSlots.syncAppointmentWindow).toHaveBeenCalled();
    });

    it('por slots[].scheduledDate, con mecánico (el mecánico sí vale)', async () => {
      const { service, workSlots } = mockedSetup();
      await service.create(
        't1',
        'u1',
        baseDto({
          slots: [
            {
              label: 'Revisión',
              durationMinutes: 75,
              scheduledDate: '2026-12-07',
              mechanicId: MECHANIC,
            },
          ],
        }),
      );
      expect(workSlots.createInTx.mock.calls[0][3]).toMatchObject({
        scheduledDate: '2026-12-07',
        mechanicId: MECHANIC,
      });
      expect(workSlots.createInTx.mock.calls[0][3].startAt).toBeUndefined();
    });

    it('un slot sin hora y otro con hora conviven; la principal puede ser la de solo día', async () => {
      const { service, workSlots } = mockedSetup();
      await service.create(
        't1',
        'u1',
        baseDto({
          slots: [
            {
              label: 'Diagnosis',
              durationMinutes: 30,
              scheduledDate: '2026-12-07',
            },
            {
              label: 'Reparación',
              durationMinutes: 120,
              startAt: '2026-12-09T08:00:00.000Z',
            },
          ],
        }),
      );
      const labels = workSlots.createInTx.mock.calls
        .map((c: any[]) => c[3].label)
        .sort();
      expect(labels).toEqual(['Diagnosis', 'Reparación']);
    });

    it('scheduledDate + startAt (raíz) es 400 y no crea la cita', async () => {
      const { service, prisma, workSlots } = mockedSetup();
      await expect(
        service.create(
          't1',
          'u1',
          baseDto({
            scheduledDate: '2026-12-07',
            startAt: '2026-12-07T09:00:00.000Z',
          }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.appointment.create).not.toHaveBeenCalled();
      expect(workSlots.createInTx).not.toHaveBeenCalled();
    });

    it.each([
      ['autoPlace', { autoPlace: true }],
      ['elevador', { bayId: BAY }],
      ['startAt', { startAt: '2026-12-07T09:00:00.000Z' }],
    ])('slots[].scheduledDate + %s es 400', async (_name, extra) => {
      const { service, prisma } = mockedSetup();
      await expect(
        service.create(
          't1',
          'u1',
          baseDto({
            slots: [
              {
                label: 'X',
                durationMinutes: 30,
                scheduledDate: '2026-12-07',
                ...extra,
              },
            ],
          }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.appointment.create).not.toHaveBeenCalled();
    });

    it('en una visita secundaria también se rechaza el día con elevador', async () => {
      const { service, prisma } = mockedSetup();
      await expect(
        service.create(
          't1',
          'u1',
          baseDto({
            slots: [
              {
                label: 'A',
                durationMinutes: 30,
                startAt: '2026-12-07T09:00:00.000Z',
              },
              {
                label: 'B',
                durationMinutes: 30,
                scheduledDate: '2026-12-08',
                bayId: BAY,
              },
            ],
          }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.appointment.create).not.toHaveBeenCalled();
    });

    it('una fecha inventada (2026-02-31) es 400', async () => {
      const { service } = mockedSetup();
      await expect(
        service.create('t1', 'u1', baseDto({ scheduledDate: '2026-02-31' })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('sin hora, sin día y sin autoPlace sigue siendo 400', async () => {
      const { service } = mockedSetup();
      await expect(
        service.create('t1', 'u1', baseDto()),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('con la visita real: la cita queda con scheduledDate y startAt a las 00:00 locales', async () => {
      const { service, prisma } = realSetup();
      // La ventana busca la visita sin hora (filtro por scheduledDate) y no encuentra ninguna con hora.
      prisma.workSlot.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where.scheduledDate
            ? {
                startAt: null,
                endAt: null,
                scheduledDate: day('2026-12-07'),
                durationMinutes: 75,
              }
            : null,
        ),
      );
      await service.create(
        't1',
        'u1',
        baseDto({ scheduledDate: '2026-12-07' }),
      );
      expect(prisma.workSlot.create.mock.calls[0][0].data).toMatchObject({
        tenantId: 't1',
        startAt: null,
        endAt: null,
        bayId: null,
        scheduledDate: day('2026-12-07'),
        status: WorkSlotStatus.PLANNED,
        appointmentId: 'apt-1',
      });
      expect(prisma.appointment.updateMany).toHaveBeenCalledWith({
        where: { id: 'apt-1', tenantId: 't1' },
        data: {
          startAt: MIDNIGHT_MADRID,
          endAt: new Date(MIDNIGHT_MADRID.getTime() + 75 * 60_000),
          scheduledDate: day('2026-12-07'),
        },
      });
    });

    it('con un mecánico de otro tenant en la visita sin hora es 404 y no crea nada', async () => {
      const { service, prisma } = realSetup();
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(
        service.create(
          't1',
          'u1',
          baseDto({
            slots: [
              {
                label: 'X',
                durationMinutes: 30,
                scheduledDate: '2026-12-07',
                mechanicId: MECHANIC,
              },
            ],
          }),
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.workSlot.create).not.toHaveBeenCalled();
    });

    it('regresión: con hora todo sigue igual (scheduledDate nulo, la cita sin scheduledDate)', async () => {
      const { service, prisma } = realSetup();
      const startAt = new Date('2026-12-07T09:00:00.000Z');
      prisma.workSlot.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where.startAt
            ? {
                startAt,
                endAt: new Date(startAt.getTime() + 75 * 60_000),
                scheduledDate: null,
                durationMinutes: 75,
              }
            : null,
        ),
      );
      await service.create(
        't1',
        'u1',
        baseDto({ startAt: startAt.toISOString() }),
      );
      expect(prisma.workSlot.create.mock.calls[0][0].data).toMatchObject({
        startAt,
        scheduledDate: null,
        status: WorkSlotStatus.PLANNED,
        isPinned: true,
      });
      expect(prisma.appointment.updateMany).toHaveBeenCalledWith({
        where: { id: 'apt-1', tenantId: 't1' },
        data: {
          startAt,
          endAt: new Date(startAt.getTime() + 75 * 60_000),
          scheduledDate: null,
        },
      });
    });
  });

  describe('editar visitas (PATCH con slots)', () => {
    const existing = {
      id: 'apt-1',
      status: AppointmentStatus.SCHEDULED,
      workOrderId: null,
      customerId: 'c1',
      vehicleId: 'v1',
      customerContactName: null,
      customerContactPhone: null,
      vehiclePlateText: null,
      title: 'Cambio de aceite',
    };

    it('quitar hora (scheduledDate) y dar hora (startAt) se pasan tal cual al sincronizador', async () => {
      const { service, prisma, workSlots } = mockedSetup();
      prisma.appointment.findFirst.mockResolvedValue(existing);
      const slots = [
        {
          id: 's1',
          label: 'A',
          durationMinutes: 30,
          scheduledDate: '2026-12-09',
        },
        {
          id: 's2',
          label: 'B',
          durationMinutes: 30,
          startAt: '2026-12-09T09:00:00.000Z',
        },
      ];
      await service.update('t1', 'apt-1', { slots }, 'u1');
      expect(workSlots.syncOwnerSlots.mock.calls[0][3]).toEqual(slots);
    });

    it('la cita que ya tenía solo una visita sin día exige al menos una con fecha; un día cuenta como fecha', async () => {
      const { service, prisma, workSlots } = mockedSetup();
      prisma.appointment.findFirst.mockResolvedValue(existing);
      await service.update(
        't1',
        'apt-1',
        {
          slots: [
            {
              id: 's1',
              label: 'A',
              durationMinutes: 30,
              scheduledDate: '2026-12-09',
            },
          ],
        },
        'u1',
      );
      expect(workSlots.syncOwnerSlots.mock.calls[0][4]).toEqual({
        userId: 'u1',
        requireDated: true,
      });
      // "Tenía fecha" incluye las visitas de solo día.
      expect(prisma.workSlot.count.mock.calls[0][0].where).toMatchObject({
        tenantId: 't1',
        appointmentId: 'apt-1',
        OR: [{ startAt: { not: null } }, { scheduledDate: { not: null } }],
      });
    });

    it('una cita con visitas solo de día (sin ninguna con hora) cuenta como que tenía fecha', async () => {
      const { service, prisma, workSlots } = mockedSetup();
      prisma.appointment.findFirst.mockResolvedValue(existing);
      prisma.workSlot.count.mockResolvedValue(1);
      await service.update(
        't1',
        'apt-1',
        { slots: [{ id: 's1', label: 'A', durationMinutes: 30 }] },
        'u1',
      );
      expect(workSlots.syncOwnerSlots.mock.calls[0][4].requireDated).toBe(true);
    });

    it('una cita de otro tenant es 404 y no sincroniza visitas', async () => {
      const { service, prisma, workSlots } = mockedSetup();
      prisma.appointment.findFirst.mockResolvedValue(null);
      await expect(
        service.update(
          't1',
          'ajena',
          {
            slots: [
              {
                id: 's1',
                label: 'A',
                durationMinutes: 30,
                scheduledDate: '2026-12-09',
              },
            ],
          },
          'u1',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.appointment.findFirst.mock.calls[0][0].where).toMatchObject(
        { tenantId: 't1', id: 'ajena' },
      );
      expect(workSlots.syncOwnerSlots).not.toHaveBeenCalled();
    });

    it('una cita anulada no admite editar visitas (409)', async () => {
      const { service, prisma } = mockedSetup();
      prisma.appointment.findFirst.mockResolvedValue({
        ...existing,
        status: AppointmentStatus.CANCELLED,
      });
      await expect(
        service.update(
          't1',
          'apt-1',
          {
            slots: [
              {
                id: 's1',
                label: 'A',
                durationMinutes: 30,
                scheduledDate: '2026-12-09',
              },
            ],
          },
          'u1',
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('recibir, anular, no se presentó y reactivar', () => {
    it('recibir el vehículo de una cita sin hora: crea la OT, enlaza las visitas y completa la cita', async () => {
      const { service, prisma, workOrders } = mockedSetup();
      prisma.appointment.findFirst.mockResolvedValue({
        id: 'apt-1',
        status: AppointmentStatus.SCHEDULED,
        workOrderId: null,
        customerId: 'c1',
        vehicleId: 'v1',
        title: 'Diagnosis',
        notes: null,
        startAt: MIDNIGHT_MADRID,
        endAt: new Date(MIDNIGHT_MADRID.getTime() + 30 * 60_000),
        scheduledDate: day('2026-12-07'),
        jobs: [
          {
            name: 'Diagnosis',
            description: null,
            durationMinutes: 30,
            position: 0,
            workSlotId: 's1',
          },
        ],
      });
      await service.receiveVehicle('t1', 'apt-1', { km: 100 });
      expect(workOrders.createFromAppointmentPartial).toHaveBeenCalled();
      expect(prisma.workSlot.updateMany).toHaveBeenCalledWith({
        where: { appointmentId: 'apt-1', tenantId: 't1' },
        data: { workOrderId: 'wo-1' },
      });
      expect(prisma.appointment.update).toHaveBeenCalledWith({
        where: { id: 'apt-1' },
        data: { workOrderId: 'wo-1', status: AppointmentStatus.COMPLETED },
      });
    });

    it.each([AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW])(
      'al marcarla %s libera también las visitas sin hora pendientes',
      async (status) => {
        const { service, prisma } = mockedSetup();
        prisma.appointment.findFirst.mockResolvedValue({
          id: 'apt-1',
          status: AppointmentStatus.SCHEDULED,
        });
        await service.setStatus('t1', 'apt-1', status);
        // Una visita sin hora está PLANNED (o UNSCHEDULED): ambas pasan a CANCELLED.
        expect(prisma.workSlot.updateMany).toHaveBeenCalledWith({
          where: expect.objectContaining({
            appointmentId: 'apt-1',
            tenantId: 't1',
            status: {
              in: [WorkSlotStatus.PLANNED, WorkSlotStatus.UNSCHEDULED],
            },
          }),
          data: { status: WorkSlotStatus.CANCELLED },
        });
      },
    );

    it('reactivar una cita anulada devuelve a PLANNED las visitas con día (o con hora) y a UNSCHEDULED las que no tienen nada', async () => {
      const { service, prisma } = mockedSetup();
      prisma.appointment.findFirst.mockResolvedValue({
        id: 'apt-1',
        status: AppointmentStatus.CANCELLED,
      });
      await service.setStatus('t1', 'apt-1', AppointmentStatus.SCHEDULED);
      const calls = prisma.workSlot.updateMany.mock.calls.map(
        (c: any[]) => c[0],
      );
      const planned = calls.find(
        (c: any) => c.data.status === WorkSlotStatus.PLANNED,
      );
      const unscheduled = calls.find(
        (c: any) => c.data.status === WorkSlotStatus.UNSCHEDULED,
      );
      expect(planned.where).toMatchObject({
        appointmentId: 'apt-1',
        tenantId: 't1',
        status: WorkSlotStatus.CANCELLED,
        OR: [{ startAt: { not: null } }, { scheduledDate: { not: null } }],
      });
      expect(unscheduled.where).toMatchObject({
        status: WorkSlotStatus.CANCELLED,
        startAt: null,
        scheduledDate: null,
      });
    });

    it('anular una cita de otro tenant es 404', async () => {
      const { service, prisma } = mockedSetup();
      prisma.appointment.findFirst.mockResolvedValue(null);
      await expect(
        service.setStatus('t1', 'ajena', AppointmentStatus.CANCELLED),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.workSlot.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('separar trabajos (En otra visita)', () => {
    const created = new Date('2026-11-01T08:00:00Z');
    const dayOnlyVisit = (id: string, jobs = 60) => ({
      id,
      status: 'PLANNED',
      startAt: null,
      endAt: null,
      scheduledDate: day('2026-12-07'),
      durationMinutes: jobs,
      waitingReason: null,
      completedAt: null,
      label: 'Visita',
      mechanicId: null,
      bayId: null,
      requiresBay: false,
      appointmentId: 'apt-1',
      workOrderId: null,
    });
    const appointment = (slots: unknown[], jobWorkSlot: string | null) => ({
      id: 'apt-1',
      status: AppointmentStatus.SCHEDULED,
      workOrderId: null,
      customerId: 'c1',
      vehicleId: 'v1',
      customerContactName: null,
      customerContactPhone: null,
      vehiclePlateText: null,
      title: '2 trabajos: Aceite, Frenos',
      createdAt: created,
      jobs: [
        {
          id: 'j1',
          name: 'Aceite',
          position: 0,
          durationMinutes: 60,
          workSlotId: jobWorkSlot,
          createdAt: created,
        },
        {
          id: 'j2',
          name: 'Frenos',
          position: 1,
          durationMinutes: 60,
          workSlotId: null,
          createdAt: created,
        },
      ],
      slots,
    });

    it('con la visita general sin hora: la visita original se acorta (sin hora de fin) y la nueva cita queda sin fecha', async () => {
      const { service, prisma } = mockedSetup();
      prisma.appointment.create.mockResolvedValue({ id: 'apt-new' });
      prisma.appointment.findFirst.mockResolvedValue(
        appointment([dayOnlyVisit('general', 120)], null),
      );
      await service.splitJobs('t1', 'apt-1', { jobIds: ['j2'] }, 'u1');
      expect(prisma.workSlot.update).toHaveBeenCalledWith({
        where: { id: 'general' },
        data: expect.objectContaining({ durationMinutes: 60, endAt: null }),
      });
      expect(prisma.workSlot.create.mock.calls[0][0].data).toMatchObject({
        appointmentId: 'apt-new',
        status: 'UNSCHEDULED',
      });
      expect(
        prisma.workSlot.create.mock.calls[0][0].data.scheduledDate,
      ).toBeUndefined();
    });

    it('una visita sin hora enlazada solo al trabajo que se va se lleva a la cita nueva, que toma su día', async () => {
      const { service, prisma } = mockedSetup();
      prisma.appointment.create.mockResolvedValue({ id: 'apt-new' });
      const moving = appointment([dayOnlyVisit('visita-j2')], null);
      moving.jobs[1].workSlotId = 'visita-j2';
      prisma.appointment.findFirst.mockResolvedValue(moving);
      // La ventana de la cita nueva se recalcula con la visita sin hora que se ha llevado.
      prisma.workSlot.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where.scheduledDate
            ? {
                startAt: null,
                endAt: null,
                scheduledDate: day('2026-12-07'),
                durationMinutes: 60,
              }
            : null,
        ),
      );
      await service.splitJobs('t1', 'apt-1', { jobIds: ['j2'] }, 'u1');
      expect(prisma.workSlot.update).toHaveBeenCalledWith({
        where: { id: 'visita-j2' },
        data: { appointmentId: 'apt-new' },
      });
      // Se recalcula la ventana de la cita nueva: queda a las 00:00 locales con su día.
      expect(prisma.appointment.updateMany).toHaveBeenCalledWith({
        where: { id: 'apt-new', tenantId: 't1' },
        data: expect.objectContaining({
          startAt: MIDNIGHT_MADRID,
          scheduledDate: day('2026-12-07'),
        }),
      });
    });

    it('un trabajo que no es de la cita es 400 también cuando todas sus visitas son de solo día', async () => {
      const { service, prisma } = mockedSetup();
      prisma.appointment.findFirst.mockResolvedValue(
        appointment([dayOnlyVisit('general', 120)], null),
      );
      await expect(
        service.splitJobs('t1', 'apt-1', { jobIds: ['otro-tenant'] }, 'u1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.appointment.create).not.toHaveBeenCalled();
    });
  });

  describe('vista de la cita (get y list)', () => {
    const row = (extra: Record<string, unknown> = {}) => ({
      id: 'apt-1',
      title: 'Revisión',
      status: AppointmentStatus.SCHEDULED,
      startAt: MIDNIGHT_MADRID,
      endAt: new Date(MIDNIGHT_MADRID.getTime() + 3_600_000),
      scheduledDate: day('2026-12-07'),
      jobs: [],
      slots: [],
      ...extra,
    });

    it('una cita sin hora sale con scheduledDate AAAA-MM-DD y timing DAY_ONLY', async () => {
      const { service, prisma } = realSetup();
      jest.restoreAllMocks();
      prisma.appointment.findFirst.mockResolvedValue(row());
      await expect(service.get('t1', 'apt-1')).resolves.toMatchObject({
        scheduledDate: '2026-12-07',
        timing: 'DAY_ONLY',
      });
      expect(prisma.appointment.findFirst.mock.calls[0][0].where).toEqual({
        id: 'apt-1',
        tenantId: 't1',
      });
    });

    it('una cita con hora sale con scheduledDate nulo y timing TIMED', async () => {
      const { service, prisma } = realSetup();
      jest.restoreAllMocks();
      prisma.appointment.findFirst.mockResolvedValue(
        row({ scheduledDate: null }),
      );
      await expect(service.get('t1', 'apt-1')).resolves.toMatchObject({
        scheduledDate: null,
        timing: 'TIMED',
      });
    });

    it('la lista del rango incluye la cita sin hora (su ventana empieza a las 00:00 locales)', async () => {
      const { service, prisma } = realSetup();
      jest.restoreAllMocks();
      prisma.appointment.findMany = jest.fn().mockResolvedValue([row()]);
      const list = await service.list('t1', {
        from: '2026-12-07',
        to: '2026-12-07',
      } as any);
      expect(prisma.appointment.findMany.mock.calls[0][0].where).toMatchObject({
        tenantId: 't1',
        startAt: { lt: new Date('2026-12-07T23:00:00.000Z') },
        endAt: { gt: MIDNIGHT_MADRID },
      });
      expect(list.map((a) => a.timing)).toEqual(['DAY_ONLY']);
    });

    it('una cita de otro tenant es 404', async () => {
      const { service, prisma } = realSetup();
      jest.restoreAllMocks();
      prisma.appointment.findFirst.mockResolvedValue(null);
      await expect(service.get('t1', 'ajena')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
