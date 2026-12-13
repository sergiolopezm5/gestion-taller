import { BadRequestException, ConflictException } from '@nestjs/common';
import { AppointmentStatus, WorkSlotStatus } from '@prisma/client';
import { AppointmentsService } from './appointments.service';

function createMocks() {
  const prisma: any = {
    $transaction: jest.fn(),
    appointment: {
      create: jest.fn().mockResolvedValue({ id: 'apt-1' }),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    appointmentJob: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    agendaEvent: { findFirst: jest.fn(), update: jest.fn() },
    customer: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
    vehicle: {
      findFirst: jest.fn().mockResolvedValue({ id: 'v1', customerId: 'c1' }),
    },
    workOrder: { findFirst: jest.fn(), updateMany: jest.fn() },
    workOrderService: { createMany: jest.fn() },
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
  const metrics = { recalculateForWorkOrder: jest.fn() };
  const workSlots = {
    createInTx: jest.fn().mockImplementation((_tx, _t, _u, input) =>
      Promise.resolve({
        id: `slot-${input.label}`,
        startAt: input.startAt ? new Date(input.startAt) : null,
      }),
    ),
    syncAppointmentWindow: jest.fn(),
    syncOwnerSlots: jest.fn().mockResolvedValue(['s1']),
    conflictsFor: jest.fn().mockResolvedValue(new Map()),
  };
  const capacity = {
    getTimeZone: jest.fn().mockResolvedValue('Europe/Madrid'),
    computeEnd: jest
      .fn()
      .mockImplementation((_t, start: Date, minutes: number) =>
        Promise.resolve(new Date(start.getTime() + minutes * 60_000)),
      ),
  };
  const service = new AppointmentsService(
    prisma,
    workOrders as any,
    metrics as any,
    workSlots as any,
    capacity as any,
  );
  // get() se prueba aparte; aquí basta con devolver la cita.
  jest.spyOn(service, 'get').mockResolvedValue({ id: 'apt-1' } as any);
  return { prisma, workOrders, metrics, workSlots, service };
}

describe('AppointmentsService', () => {
  it('creates a main slot with the total duration of the jobs when no slots are sent', async () => {
    const { service, workSlots, prisma } = createMocks();
    await service.create('t1', 'u1', {
      startAt: '2026-11-16T08:00:00.000Z',
      vehiclePlateText: '1234abc',
      jobs: [
        { name: 'Diagnosis', durationMinutes: 30 },
        { name: 'Cambio aceite', durationMinutes: 45 },
      ],
    } as any);

    expect(prisma.appointment.create.mock.calls[0][0].data).toMatchObject({
      tenantId: 't1',
      vehiclePlateText: '1234ABC',
      title: '2 trabajos: Diagnosis, Cambio aceite',
    });
    expect(workSlots.createInTx).toHaveBeenCalledTimes(1);
    expect(workSlots.createInTx.mock.calls[0][3]).toMatchObject({
      durationMinutes: 75,
      startAt: '2026-11-16T08:00:00.000Z',
      appointmentId: 'apt-1',
    });
    expect(workSlots.syncAppointmentWindow).toHaveBeenCalledWith(
      prisma,
      't1',
      'apt-1',
    );
  });

  it('creates every requested slot (diagnosis today + repair without date yet)', async () => {
    const { service, workSlots } = createMocks();
    await service.create('t1', 'u1', {
      vehiclePlateText: '1234ABC',
      jobs: [{ name: 'Ruido delantero', durationMinutes: 30 }],
      slots: [
        {
          label: 'Diagnosis',
          durationMinutes: 30,
          startAt: '2026-11-16T08:00:00.000Z',
        },
        { label: 'Reparación', durationMinutes: 120 },
      ],
    } as any);
    expect(workSlots.createInTx).toHaveBeenCalledTimes(2);
    expect(workSlots.createInTx.mock.calls[1][3]).toMatchObject({
      label: 'Reparación',
      durationMinutes: 120,
    });
  });

  it('requires a date (or auto placement) for the main slot', async () => {
    const { service } = createMocks();
    await expect(
      service.create('t1', 'u1', {
        vehiclePlateText: '1234ABC',
        jobs: [{ name: 'Diagnosis', durationMinutes: 30 }],
        slots: [{ label: 'Diagnosis', durationMinutes: 30 }],
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('receives the vehicle: creates the work order, its services and moves the slots', async () => {
    const { service, prisma, workOrders, metrics } = createMocks();
    prisma.appointment.findFirst.mockResolvedValue({
      id: 'apt-1',
      status: AppointmentStatus.CONFIRMED,
      workOrderId: null,
      customerId: 'c1',
      vehicleId: 'v1',
      title: 'Diagnosis',
      notes: null,
      startAt: new Date('2026-11-16T08:00:00Z'),
      endAt: new Date('2026-11-16T08:30:00Z'),
      jobs: [
        {
          name: 'Diagnosis',
          description: null,
          durationMinutes: 30,
          position: 0,
        },
      ],
    });

    await service.receiveVehicle('t1', 'apt-1', {
      km: 123456,
      promisedAt: '2026-11-18T17:00:00.000Z',
    });

    expect(workOrders.createFromAppointmentPartial).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({
        title: 'Diagnosis',
        notes: null,
        customerId: 'c1',
        vehicleId: 'v1',
        km: 123456,
        promisedAt: '2026-11-18T17:00:00.000Z',
      }),
      prisma,
      undefined,
    );
    expect(workOrders.assignFreeShelf).toHaveBeenCalledWith('t1', 'wo-1');
    expect(
      prisma.workOrderService.createMany.mock.calls[0][0].data[0],
    ).toMatchObject({
      workOrderId: 'wo-1',
      name: 'Diagnosis',
      estimatedMinutes: 30,
    });
    expect(metrics.recalculateForWorkOrder).toHaveBeenCalledWith(
      't1',
      'wo-1',
      prisma,
    );
    expect(prisma.workSlot.updateMany).toHaveBeenCalledWith({
      where: { appointmentId: 'apt-1', tenantId: 't1' },
      data: { workOrderId: 'wo-1' },
    });
    expect(prisma.appointment.update).toHaveBeenCalledWith({
      where: { id: 'apt-1' },
      data: { workOrderId: 'wo-1', status: AppointmentStatus.COMPLETED },
    });
  });

  describe('marca y modelo del vehículo temporal', () => {
    const tempAppointment = {
      id: 'apt-t',
      status: AppointmentStatus.SCHEDULED,
      workOrderId: null,
      customerId: null,
      vehicleId: null,
      customerContactName: 'Ana',
      customerContactPhone: null,
      vehiclePlateText: '1234ABC',
      vehicleBrandText: 'Seat',
      vehicleModelText: 'Ibiza',
      title: 'Aceite',
      notes: null,
      startAt: new Date('2026-11-16T08:00:00Z'),
      endAt: new Date('2026-11-16T08:30:00Z'),
      jobs: [
        { name: 'Aceite', description: null, durationMinutes: 30, position: 0 },
      ],
    };

    it('create normalizes brand and model (trim, empty to null, no uppercase)', async () => {
      const { service, prisma } = createMocks();
      await service.create('t1', 'u1', {
        startAt: '2026-11-16T08:00:00.000Z',
        vehiclePlateText: '1234abc',
        vehicleBrandText: '  Seat ',
        vehicleModelText: '  ',
        jobs: [{ name: 'Aceite', durationMinutes: 30 }],
      } as any);
      expect(prisma.appointment.create.mock.calls[0][0].data).toMatchObject({
        vehiclePlateText: '1234ABC',
        vehicleBrandText: 'Seat',
        vehicleModelText: null,
      });
    });

    it('create rejects vehicleId together with brand or model', async () => {
      const { service, prisma } = createMocks();
      await expect(
        service.create('t1', 'u1', {
          startAt: '2026-11-16T08:00:00.000Z',
          vehicleId: 'v1',
          vehicleModelText: 'Ibiza',
          jobs: [{ name: 'Aceite', durationMinutes: 30 }],
        } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.appointment.create).not.toHaveBeenCalled();
    });

    it('create nulls them with a registered vehicle', async () => {
      const { service, prisma } = createMocks();
      await service.create('t1', 'u1', {
        startAt: '2026-11-16T08:00:00.000Z',
        vehicleId: 'v1',
        jobs: [{ name: 'Aceite', durationMinutes: 30 }],
      } as any);
      expect(prisma.appointment.create.mock.calls[0][0].data).toMatchObject({
        vehicleBrandText: null,
        vehicleModelText: null,
      });
    });

    it('the follow-up appointment inherits all three temporary fields from the work order', async () => {
      const { service, prisma } = createMocks();
      prisma.workOrder.findFirst.mockResolvedValue({
        id: 'wo-9',
        invoicedAt: null,
        status: 'IN_PROGRESS',
        customerId: null,
        vehicleId: null,
        vehiclePlateText: '1234ABC',
        vehicleBrandText: 'Seat',
        vehicleModelText: 'Ibiza',
      });
      await service.create('t1', 'u1', {
        workOrderId: 'wo-9',
        startAt: '2026-11-16T08:00:00.000Z',
        jobs: [{ name: 'Aceite', durationMinutes: 30 }],
      } as any);
      expect(prisma.appointment.create.mock.calls[0][0].data).toMatchObject({
        vehiclePlateText: '1234ABC',
        vehicleBrandText: 'Seat',
        vehicleModelText: 'Ibiza',
      });
    });

    it('update changes them, empty clears, and a registered vehicle clears them', async () => {
      const { service, prisma } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue(tempAppointment);
      await service.update('t1', 'apt-t', {
        vehicleBrandText: ' Ford ',
        vehicleModelText: '',
      } as any);
      expect(prisma.appointment.update.mock.calls[0][0].data).toMatchObject({
        vehiclePlateText: '1234ABC',
        vehicleBrandText: 'Ford',
        vehicleModelText: null,
      });

      prisma.appointment.update.mockClear();
      await service.update('t1', 'apt-t', { vehicleId: 'v1' } as any);
      expect(prisma.appointment.update.mock.calls[0][0].data).toMatchObject({
        vehicleId: 'v1',
        vehiclePlateText: null,
        vehicleBrandText: null,
        vehicleModelText: null,
      });
    });

    it('update rejects vehicleId together with brand or model', async () => {
      const { service, prisma } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue(tempAppointment);
      await expect(
        service.update('t1', 'apt-t', {
          vehicleId: 'v1',
          vehicleBrandText: 'Seat',
        } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.appointment.update).not.toHaveBeenCalled();
    });

    it('receiving the vehicle copies plate, brand and model to the work order', async () => {
      const { service, prisma, workOrders } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue(tempAppointment);
      await service.receiveVehicle('t1', 'apt-t', {});
      expect(workOrders.createFromAppointmentPartial).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({
          vehicleId: null,
          vehiclePlateText: '1234ABC',
          vehicleBrandText: 'Seat',
          vehicleModelText: 'Ibiza',
        }),
        prisma,
        undefined,
      );
    });

    it('receiving the vehicle with a registered vehicle chosen sends no temporary brand or model', async () => {
      const { service, prisma, workOrders } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue(tempAppointment);
      await service.receiveVehicle('t1', 'apt-t', { vehicleId: 'v1' } as any);
      expect(
        workOrders.createFromAppointmentPartial.mock.calls[0][1],
      ).toMatchObject({
        vehicleId: 'v1',
        vehicleBrandText: null,
        vehicleModelText: null,
      });
    });

    it('splitJobs keeps plate, brand and model in the new appointment', async () => {
      const { service, prisma } = createMocks();
      prisma.appointment.create.mockResolvedValue({ id: 'apt-new' });
      const created = new Date('2026-11-01T08:00:00Z');
      prisma.appointment.findFirst.mockResolvedValue({
        ...tempAppointment,
        id: 'apt-1',
        title: '2 trabajos: Aceite, Frenos',
        createdAt: created,
        jobs: [
          {
            id: 'j1',
            name: 'Aceite',
            position: 0,
            durationMinutes: 60,
            workSlotId: null,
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
        slots: [
          {
            id: 'general',
            status: 'PLANNED',
            startAt: new Date('2026-11-30T08:00:00Z'),
            endAt: new Date('2026-11-30T10:00:00Z'),
            durationMinutes: 120,
            waitingReason: null,
            completedAt: null,
            label: '2 trabajos: Aceite, Frenos',
            mechanicId: 'mec-1',
            bayId: null,
            requiresBay: false,
            appointmentId: 'apt-1',
            workOrderId: null,
          },
        ],
      });
      await service.splitJobs('t1', 'apt-1', { jobIds: ['j2'] }, 'u1');
      expect(prisma.appointment.create.mock.calls[0][0].data).toMatchObject({
        vehiclePlateText: '1234ABC',
        vehicleBrandText: 'Seat',
        vehicleModelText: 'Ibiza',
      });
    });
  });

  it('checks the vehicle back in when the appointment continues an existing work order', async () => {
    const { service, prisma, workOrders } = createMocks();
    prisma.appointment.findFirst.mockResolvedValue({
      id: 'apt-2',
      status: AppointmentStatus.SCHEDULED,
      workOrderId: 'wo-9',
      jobs: [],
    });
    await service.receiveVehicle('t1', 'apt-2', {});
    expect(workOrders.createFromAppointmentPartial).not.toHaveBeenCalled();
    expect(workOrders.assignFreeShelf).not.toHaveBeenCalled();
    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'wo-9', tenantId: 't1' },
        data: expect.objectContaining({
          checkedInAt: expect.any(Date),
          checkedOutAt: null,
        }),
      }),
    );
  });

  it('does not receive a cancelled appointment', async () => {
    const { service, prisma } = createMocks();
    prisma.appointment.findFirst.mockResolvedValue({
      id: 'apt-3',
      status: AppointmentStatus.CANCELLED,
      jobs: [],
    });
    await expect(service.receiveVehicle('t1', 'apt-3')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('frees the agenda when an appointment is cancelled', async () => {
    const { service, prisma } = createMocks();
    prisma.appointment.findFirst.mockResolvedValue({
      id: 'apt-1',
      status: AppointmentStatus.SCHEDULED,
    });
    await service.setStatus('t1', 'apt-1', AppointmentStatus.CANCELLED);
    expect(prisma.workSlot.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        appointmentId: 'apt-1',
        tenantId: 't1',
      }),
      data: { status: WorkSlotStatus.CANCELLED },
    });
  });

  describe('update con visitas', () => {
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

    it('does not touch the visits when they are not sent', async () => {
      const { service, prisma, workSlots } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue(existing);
      await service.update('t1', 'apt-1', { notes: 'Llamar antes' }, 'u1');
      expect(workSlots.syncOwnerSlots).not.toHaveBeenCalled();
    });

    it('syncs the full list of visits and returns their warnings', async () => {
      const { service, prisma, workSlots } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue(existing);
      const slots = [
        {
          id: 's1',
          label: 'Diagnosis',
          durationMinutes: 30,
          startAt: '2026-11-17T09:00:00.000Z',
        },
      ];
      const result = await service.update('t1', 'apt-1', { slots }, 'u1');
      expect(workSlots.syncOwnerSlots).toHaveBeenCalledWith(
        prisma,
        't1',
        { appointmentId: 'apt-1', workOrderId: null },
        slots,
        { userId: 'u1', requireDated: true },
      );
      expect(workSlots.conflictsFor).toHaveBeenCalledWith('t1', ['s1']);
      expect(result).toMatchObject({ warnings: [] });
    });

    it('refuses to edit the visits of a received appointment', async () => {
      const { service, prisma } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue({
        ...existing,
        status: AppointmentStatus.COMPLETED,
      });
      await expect(
        service.update(
          't1',
          'apt-1',
          { slots: [{ label: 'X', durationMinutes: 30, startAt: null }] },
          'u1',
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('trabajos de la cita', () => {
    const created = new Date('2026-11-01T08:00:00Z');

    it('keeps the ids (and the planning) of the jobs that already existed when editing', async () => {
      const { service, prisma } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue({
        id: 'apt-1',
        status: AppointmentStatus.SCHEDULED,
        workOrderId: null,
        customerId: 'c1',
        vehicleId: 'v1',
        title: '2 trabajos: Aceite, Frenos',
      });
      prisma.appointmentJob.findMany.mockResolvedValue([
        { id: 'j1' },
        { id: 'j2' },
      ]);
      await service.update(
        't1',
        'apt-1',
        {
          jobs: [
            { id: 'j1', name: 'Aceite', durationMinutes: 45 },
            { name: 'Filtros', durationMinutes: 30 },
          ],
        } as any,
        'u1',
      );
      expect(prisma.appointmentJob.deleteMany).toHaveBeenCalledWith({
        where: {
          appointmentId: 'apt-1',
          id: { notIn: ['j1'] },
          tenantId: 't1',
        },
      });
      expect(prisma.appointmentJob.update).toHaveBeenCalledWith({
        where: { id: 'j1' },
        data: expect.objectContaining({
          name: 'Aceite',
          durationMinutes: 45,
          position: 0,
        }),
      });
      expect(prisma.appointmentJob.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          appointmentId: 'apt-1',
          name: 'Filtros',
          position: 1,
        }),
      });
    });

    it('the services created on reception keep the visit their job was planned in', async () => {
      const { service, prisma } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue({
        id: 'apt-1',
        status: AppointmentStatus.SCHEDULED,
        workOrderId: null,
        title: '2 trabajos: Aceite, Frenos',
        notes: null,
        startAt: new Date('2026-11-16T08:00:00Z'),
        endAt: new Date('2026-11-16T10:00:00Z'),
        jobs: [
          {
            name: 'Aceite',
            description: null,
            durationMinutes: 60,
            position: 0,
            workSlotId: 'slot-sergio',
          },
          {
            name: 'Frenos',
            description: null,
            durationMinutes: 60,
            position: 1,
            workSlotId: null,
          },
        ],
      });
      await service.receiveVehicle('t1', 'apt-1', {});
      expect(prisma.workOrderService.createMany.mock.calls[0][0].data).toEqual([
        expect.objectContaining({ name: 'Aceite', workSlotId: 'slot-sergio' }),
        expect.objectContaining({ name: 'Frenos', workSlotId: null }),
      ]);
    });

    describe('servicio principal al recibir (T-0054)', () => {
      const appointmentWith = (jobs: unknown[]) => ({
        id: 'apt-1',
        status: AppointmentStatus.SCHEDULED,
        workOrderId: null,
        title: 'Cita',
        notes: null,
        startAt: new Date('2026-11-16T08:00:00Z'),
        endAt: new Date('2026-11-16T09:30:00Z'),
        jobs,
      });

      it('el trabajo de menor position es el principal, aunque no venga primero', async () => {
        const { service, prisma } = createMocks();
        prisma.appointment.findFirst.mockResolvedValue(
          appointmentWith([
            {
              name: 'Frenos',
              description: null,
              durationMinutes: 60,
              position: 2,
              workSlotId: null,
            },
            {
              name: 'Aceite',
              description: null,
              durationMinutes: 30,
              position: 0,
              workSlotId: null,
            },
            {
              name: 'Filtros',
              description: null,
              durationMinutes: 30,
              position: 1,
              workSlotId: null,
            },
          ]),
        );
        await service.receiveVehicle('t1', 'apt-1', {});
        const data = prisma.workOrderService.createMany.mock.calls[0][0].data;
        expect(data.map((s: any) => [s.name, s.isDefault])).toEqual([
          ['Frenos', false],
          ['Aceite', true],
          ['Filtros', false],
        ]);
        expect(data.every((s: any) => s.tenantId === 't1')).toBe(true);
      });

      it('con varios trabajos hay exactamente un principal', async () => {
        const { service, prisma } = createMocks();
        prisma.appointment.findFirst.mockResolvedValue(
          appointmentWith([
            {
              name: 'A',
              description: null,
              durationMinutes: 30,
              position: 0,
              workSlotId: null,
            },
            {
              name: 'B',
              description: null,
              durationMinutes: 30,
              position: 0,
              workSlotId: null,
            },
          ]),
        );
        await service.receiveVehicle('t1', 'apt-1', {});
        const data = prisma.workOrderService.createMany.mock.calls[0][0].data;
        expect(data.filter((s: any) => s.isDefault)).toHaveLength(1);
      });

      it('sin trabajos, el servicio de respaldo (titulo de la cita) es el principal', async () => {
        const { service, prisma } = createMocks();
        prisma.appointment.findFirst.mockResolvedValue(appointmentWith([]));
        await service.receiveVehicle('t1', 'apt-1', {});
        const data = prisma.workOrderService.createMany.mock.calls[0][0].data;
        expect(data).toHaveLength(1);
        expect(data[0]).toMatchObject({
          name: 'Cita',
          isDefault: true,
          estimatedMinutes: 90,
        });
      });
    });

    it('"En otra visita": moves the jobs to a new undated appointment and shortens the general visit', async () => {
      const { service, prisma } = createMocks();
      prisma.appointment.create.mockResolvedValue({ id: 'apt-new' });
      const general = {
        id: 'general',
        status: 'PLANNED',
        startAt: new Date('2026-11-30T08:00:00Z'),
        endAt: new Date('2026-11-30T10:00:00Z'),
        durationMinutes: 120,
        waitingReason: null,
        completedAt: null,
        label: '2 trabajos: Aceite, Frenos',
        mechanicId: 'mec-1',
        bayId: null,
        requiresBay: false,
        appointmentId: 'apt-1',
        workOrderId: null,
      };
      prisma.appointment.findFirst.mockResolvedValue({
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
            workSlotId: null,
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
        slots: [general],
      });

      await service.splitJobs('t1', 'apt-1', { jobIds: ['j2'] }, 'u1');

      expect(prisma.appointment.create.mock.calls[0][0].data).toMatchObject({
        customerId: 'c1',
        vehicleId: 'v1',
        title: 'Frenos',
        status: AppointmentStatus.SCHEDULED,
      });
      expect(prisma.appointmentJob.updateMany).toHaveBeenCalledWith({
        where: { appointmentId: 'apt-1', id: { in: ['j2'] }, tenantId: 't1' },
        data: { appointmentId: 'apt-new' },
      });
      expect(prisma.workSlot.create.mock.calls[0][0].data).toMatchObject({
        appointmentId: 'apt-new',
        label: 'Frenos',
        durationMinutes: 60,
        status: 'UNSCHEDULED',
      });
      expect(prisma.workSlot.update).toHaveBeenCalledWith({
        where: { id: 'general' },
        data: {
          durationMinutes: 60,
          label: 'Aceite',
          endAt: new Date('2026-11-30T09:00:00Z'),
        },
      });
      expect(prisma.appointment.update).toHaveBeenCalledWith({
        where: { id: 'apt-1' },
        data: { title: 'Aceite' },
      });
    });

    it('refuses to move every job (the whole appointment should move instead)', async () => {
      const { service, prisma } = createMocks();
      prisma.appointment.findFirst.mockResolvedValue({
        id: 'apt-1',
        status: AppointmentStatus.SCHEDULED,
        title: 'Aceite',
        createdAt: created,
        jobs: [
          {
            id: 'j1',
            name: 'Aceite',
            position: 0,
            durationMinutes: 60,
            workSlotId: null,
            createdAt: created,
          },
        ],
        slots: [],
      });
      await expect(
        service.splitJobs('t1', 'apt-1', { jobIds: ['j1'] }, 'u1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('no longer accepts the "confirmed" status', async () => {
    const { service, prisma } = createMocks();
    prisma.appointment.findFirst.mockResolvedValue({
      id: 'apt-1',
      status: AppointmentStatus.SCHEDULED,
    });
    await expect(
      service.setStatus('t1', 'apt-1', AppointmentStatus.CONFIRMED),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
