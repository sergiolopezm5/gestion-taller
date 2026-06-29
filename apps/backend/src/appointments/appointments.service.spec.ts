import { AppointmentsService } from './appointments.service';

describe('AppointmentsService', () => {
  const txMock = {
    appointment: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    appointmentJob: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    customer: {
      findFirst: jest.fn(),
    },
    vehicle: {
      findFirst: jest.fn(),
    },
    workOrderService: {
      createMany: jest.fn(),
    },
  };
  const prismaMock = {
    $transaction: jest.fn((callback: (tx: typeof txMock) => Promise<unknown>) =>
      callback(txMock),
    ),
    appointment: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const scheduleServiceMock = {
    resolveCapacityResource: jest.fn(),
  };
  const workOrdersServiceMock = {
    createFromAppointmentPartial: jest.fn(),
  };
  const workOrderTimeMetricsMock = {
    recalculateForWorkOrder: jest.fn(),
  };

  let service: AppointmentsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AppointmentsService(
      prismaMock as any,
      scheduleServiceMock as any,
      workOrdersServiceMock as any,
      workOrderTimeMetricsMock as any,
    );
  });

  it('creates appointment jobs and derives appointment duration from them', async () => {
    scheduleServiceMock.resolveCapacityResource.mockResolvedValue({ id: 'res-1' });
    txMock.appointment.create.mockResolvedValue({ id: 'appt-1' });

    await service.create('tenant-1', 'user-1', {
      resourceId: 'res-1',
      startAt: '2026-06-21T08:00:00.000Z',
      endAt: '2026-06-21T09:00:00.000Z',
      vehiclePlateText: '1234ABC',
      jobs: [
        { name: 'Revision', durationMinutes: 45, description: 'General' },
        { name: 'Frenos', durationMinutes: 60 },
      ],
    });

    expect(txMock.appointment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: '2 servicios: Revision, Frenos',
          startAt: new Date('2026-06-21T08:00:00.000Z'),
          endAt: new Date('2026-06-21T09:45:00.000Z'),
          jobs: {
            create: [
              expect.objectContaining({
                tenantId: 'tenant-1',
                name: 'Revision',
                description: 'General',
                durationMinutes: 45,
                position: 0,
              }),
              expect.objectContaining({
                tenantId: 'tenant-1',
                name: 'Frenos',
                description: null,
                durationMinutes: 60,
                position: 1,
              }),
            ],
          },
        }),
      }),
    );
  });

  it('converts appointment jobs into work order services with estimated minutes', async () => {
    txMock.appointment.findFirst.mockResolvedValue({
      id: 'appt-1',
      title: '2 servicios: Revision, Frenos',
      notes: null,
      customerId: 'cust-1',
      vehicleId: 'veh-1',
      vehiclePlateText: null,
      customerContactName: null,
      customerContactPhone: null,
      workOrderId: null,
      startAt: new Date('2026-06-21T08:00:00.000Z'),
      endAt: new Date('2026-06-21T09:45:00.000Z'),
      jobs: [
        { name: 'Revision', description: 'General', durationMinutes: 45, position: 0 },
        { name: 'Frenos', description: null, durationMinutes: 60, position: 1 },
      ],
    });
    workOrdersServiceMock.createFromAppointmentPartial.mockResolvedValue({ id: 'wo-1' });
    txMock.workOrderService.createMany.mockResolvedValue({ count: 2 });
    txMock.appointment.update.mockResolvedValue({ id: 'appt-1', workOrderId: 'wo-1' });

    await service.convertToWorkOrder(
      'tenant-1',
      'appt-1',
      {
        km: 120000,
        notes: 'Cliente autoriza diagnosis',
        consentSignature: {
          signatureImageDataUrl: 'data:image/png;base64,aGVsbG8=',
        },
      },
      'user-1',
    );

    expect(workOrdersServiceMock.createFromAppointmentPartial).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        customerId: 'cust-1',
        vehicleId: 'veh-1',
        km: 120000,
        notes: expect.stringContaining('Cliente autoriza diagnosis'),
        consentSignature: expect.objectContaining({
          signatureImageDataUrl: 'data:image/png;base64,aGVsbG8=',
        }),
      }),
      txMock,
      'user-1',
    );

    expect(txMock.workOrderService.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          tenantId: 'tenant-1',
          workOrderId: 'wo-1',
          name: 'Revision',
          description: 'General',
          estimatedMinutes: 45,
          position: 0,
        }),
        expect.objectContaining({
          tenantId: 'tenant-1',
          workOrderId: 'wo-1',
          name: 'Frenos',
          description: null,
          estimatedMinutes: 60,
          position: 1,
        }),
      ],
    });
    expect(workOrderTimeMetricsMock.recalculateForWorkOrder).toHaveBeenCalledWith(
      'tenant-1',
      'wo-1',
      txMock,
    );
  });

  it('copies temporary appointment entities into structured work order fields', async () => {
    txMock.appointment.findFirst.mockResolvedValue({
      id: 'appt-temp',
      title: 'Diagnosis',
      notes: 'Revisar ruido',
      customerId: null,
      vehicleId: null,
      vehiclePlateText: '1234ABC',
      customerContactName: 'Cliente temporal',
      customerContactPhone: '600123123',
      workOrderId: null,
      startAt: new Date('2026-06-21T08:00:00.000Z'),
      endAt: new Date('2026-06-21T09:00:00.000Z'),
      jobs: [{ name: 'Diagnosis', description: null, durationMinutes: 60, position: 0 }],
    });
    workOrdersServiceMock.createFromAppointmentPartial.mockResolvedValue({ id: 'wo-temp' });
    txMock.workOrderService.createMany.mockResolvedValue({ count: 1 });
    txMock.appointment.update.mockResolvedValue({ id: 'appt-temp', workOrderId: 'wo-temp' });

    await service.convertToWorkOrder('tenant-1', 'appt-temp', {}, 'user-1');

    expect(workOrdersServiceMock.createFromAppointmentPartial).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        customerContactName: 'Cliente temporal',
        customerContactPhone: '600123123',
        vehiclePlateText: '1234ABC',
        notes: expect.not.stringContaining('Matrícula temporal'),
      }),
      txMock,
      'user-1',
    );
  });
});
