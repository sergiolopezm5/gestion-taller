import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import { WorkSlotsService } from '../work-slots/work-slots.service';
import { TimeEntriesService } from './time-entries.service';

describe('TimeEntriesService', () => {
  let service: TimeEntriesService;

  const prismaMock = {
    timeEntry: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    workOrder: {
      findFirst: jest.fn(),
    },
    workOrderService: {
      findFirst: jest.fn(),
    },
    user: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const metricsMock = {
    recalculateForWorkOrder: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.user.findMany.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TimeEntriesService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: WorkOrderTimeMetricsService, useValue: metricsMock },
        { provide: WorkSlotsService, useValue: { onTimerStarted: jest.fn() } },
      ],
    }).compile();

    service = module.get<TimeEntriesService>(TimeEntriesService);
  });

  it('filters time entries by work-order service when requested', async () => {
    prismaMock.timeEntry.findMany.mockResolvedValue([]);

    await service.list('tenant-1', 'user-1', Role.ADMIN, {
      workOrderServiceId: 'srv-1',
    });

    expect(prismaMock.timeEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          workOrderServiceId: 'srv-1',
        }),
        include: expect.objectContaining({
          workOrderServiceLabor: {
            select: {
              id: true,
              serviceId: true,
              name: true,
              status: true,
            },
          },
        }),
      }),
    );
  });

  it('returns a complete tenant-safe daily history with aggregates', async () => {
    prismaMock.timeEntry.findMany.mockResolvedValue([
      {
        id: 'te-1',
        tenantId: 'tenant-1',
        workOrderId: 'wo-1',
        userId: 'user-1',
        workOrderServiceId: 'srv-1',
        startedAt: new Date('2026-07-01T22:30:00.000Z'),
        finishedAt: new Date('2026-07-02T00:30:00.000Z'),
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        user: {
          id: 'user-1',
          email: 'mecanico@taller.test',
          displayName: 'Mecánico Uno',
          role: Role.MECHANIC,
        },
        workOrder: {
          id: 'wo-1',
          internalNumber: 'OT-1',
          vehicleId: 'vehicle-1',
          vehiclePlateText: null,
          vehicle: { plate: '1234ABC', brand: 'Seat', model: 'León' },
          customer: { name: 'Cliente' },
        },
        workOrderService: { id: 'srv-1', name: 'Revisión' },
      },
    ]);

    const result = await service.history('tenant-1', 'admin-1', Role.ADMIN, {
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-02T00:00:00.000Z',
    });

    expect(prismaMock.timeEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          startedAt: {
            gte: new Date('2026-07-01T00:00:00.000Z'),
            lt: new Date('2026-07-02T00:00:00.000Z'),
          },
          finishedAt: { not: null },
        }),
      }),
    );
    expect(result.totalSeconds).toBe(7200);
    expect(result.totalsByMechanic).toEqual([
      expect.objectContaining({ userId: 'user-1', totalSeconds: 7200 }),
    ]);
    expect(result.totalsByWorkOrder).toEqual([
      expect.objectContaining({ workOrderId: 'wo-1', totalSeconds: 7200 }),
    ]);
  });

  it('forces mechanics to their own history even when another user is requested', async () => {
    prismaMock.timeEntry.findMany.mockResolvedValue([]);

    await service.history('tenant-1', 'mechanic-1', Role.MECHANIC, {
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-02T00:00:00.000Z',
      userId: 'other-user',
    });

    expect(prismaMock.timeEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          userId: 'mechanic-1',
        }),
      }),
    );
  });

  it('keeps vehicle history inside the current tenant relation', async () => {
    prismaMock.timeEntry.findMany.mockResolvedValue([]);

    await service.history('tenant-1', 'admin-1', Role.ADMIN, {
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-02T00:00:00.000Z',
      vehicleId: '11111111-1111-4111-8111-111111111111',
    });

    expect(prismaMock.timeEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          workOrder: {
            is: {
              tenantId: 'tenant-1',
              vehicleId: '11111111-1111-4111-8111-111111111111',
            },
          },
        }),
      }),
    );
  });

  it('builds available work orders from the tenant day without active management filters', async () => {
    prismaMock.timeEntry.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          workOrderId: 'wo-available',
          workOrder: {
            internalNumber: '42',
            vehiclePlateText: null,
            vehicle: { plate: '1234ABC', brand: 'Seat', model: 'León' },
          },
        },
      ] as never);

    const result = await service.history('tenant-1', 'admin-1', Role.ADMIN, {
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-02T00:00:00.000Z',
      workOrderId: 'wo-filtered',
      userId: 'mechanic-filtered',
    });

    const availabilityQuery = prismaMock.timeEntry.findMany.mock.calls[1][0];
    expect(availabilityQuery.where).toEqual({
      tenantId: 'tenant-1',
      startedAt: {
        gte: new Date('2026-07-01T00:00:00.000Z'),
        lt: new Date('2026-07-02T00:00:00.000Z'),
      },
      finishedAt: { not: null },
    });
    expect(result.availableWorkOrders).toEqual([
      {
        workOrderId: 'wo-available',
        internalNumber: '42',
        vehicleLabel: '1234ABC · Seat León',
      },
    ]);
  });

  it('labels a work order with a temporary vehicle using its temporary brand and model', async () => {
    prismaMock.timeEntry.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          workOrderId: 'wo-temp',
          workOrder: {
            internalNumber: '43',
            vehiclePlateText: '9999ZZZ',
            vehicleBrandText: 'Seat',
            vehicleModelText: 'Ibiza',
            vehicle: null,
          },
        },
        {
          workOrderId: 'wo-plain',
          workOrder: {
            internalNumber: '44',
            vehiclePlateText: '8888YYY',
            vehicleBrandText: null,
            vehicleModelText: null,
            vehicle: null,
          },
        },
      ] as never);

    const result = await service.history('tenant-1', 'admin-1', Role.ADMIN, {
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-02T00:00:00.000Z',
    });

    expect(result.availableWorkOrders).toEqual([
      {
        workOrderId: 'wo-temp',
        internalNumber: '43',
        vehicleLabel: '9999ZZZ · Seat Ibiza',
      },
      {
        workOrderId: 'wo-plain',
        internalNumber: '44',
        vehicleLabel: '8888YYY',
      },
    ]);
  });

  it('limits available work orders to the authenticated mechanic', async () => {
    prismaMock.timeEntry.findMany.mockResolvedValue([]);

    await service.history('tenant-1', 'mechanic-1', Role.MECHANIC, {
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-02T00:00:00.000Z',
    });

    expect(prismaMock.timeEntry.findMany.mock.calls[1][0].where).toEqual(
      expect.objectContaining({
        tenantId: 'tenant-1',
        userId: 'mechanic-1',
      }),
    );
  });

  it('rejects history ranges longer than a local day', async () => {
    await expect(
      service.history('tenant-1', 'admin-1', Role.ADMIN, {
        from: '2026-07-01T00:00:00.000Z',
        to: '2026-07-02T03:00:01.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uses the main service when a self-started entry has no service (T-0054)', async () => {
    const create = jest
      .fn()
      .mockResolvedValue({ id: 'te-1', workOrderId: 'wo-1' });
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
        workOrderService: {
          findFirst: jest.fn().mockResolvedValue({ id: 'srv-main' }),
        },
        timeEntry: {
          findFirst: jest.fn().mockResolvedValue(null),
          create,
          update: jest.fn(),
        },
      }),
    );

    await service.startOwn('tenant-1', 'user-1', { workOrderId: 'wo-1' });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ workOrderServiceId: 'srv-main' }),
      }),
    );
  });

  it('sends a clock on a General labor to the main service (T-0054)', async () => {
    const create = jest
      .fn()
      .mockResolvedValue({ id: 'te-1', workOrderId: 'wo-1' });
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
        workOrderService: {
          findFirst: jest.fn().mockResolvedValue({ id: 'srv-main' }),
        },
        workOrderServiceLabor: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'labor-1',
            serviceId: null,
            mechanicId: null,
            status: 'PENDING',
            workOrder: { status: 'IN_PROGRESS' },
          }),
          updateMany: jest.fn(),
        },
        timeEntry: {
          findFirst: jest.fn().mockResolvedValue(null),
          create,
          update: jest.fn(),
        },
      }),
    );

    await service.startOwn('tenant-1', 'user-1', {
      workOrderId: 'wo-1',
      workOrderServiceLaborId: 'labor-1',
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          workOrderServiceId: 'srv-main',
          workOrderServiceLaborId: 'labor-1',
        }),
      }),
    );
  });

  it('creates a time entry and recalculates metrics', async () => {
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        workOrder: {
          findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }),
        },
        workOrderService: {
          findFirst: jest.fn().mockResolvedValue({ id: 'srv-1' }),
        },
        timeEntry: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest
            .fn()
            .mockResolvedValue({ id: 'te-1', workOrderId: 'wo-1' }),
          update: jest.fn(),
        },
      }),
    );

    await service.startOwn('tenant-1', 'user-1', {
      workOrderId: 'wo-1',
      workOrderServiceId: 'srv-1',
    });

    expect(metricsMock.recalculateForWorkOrder).toHaveBeenCalledWith(
      'tenant-1',
      'wo-1',
      expect.any(Object),
      expect.any(Date),
    );
  });

  it('validates and stores a labor inside the same tenant, work order and service', async () => {
    const laborFindFirst = jest.fn().mockResolvedValue({
      id: 'labor-1',
      serviceId: 'srv-1',
      mechanicId: null,
      status: 'PENDING',
      workOrder: { status: 'IN_PROGRESS' },
    });
    const create = jest
      .fn()
      .mockResolvedValue({ id: 'te-1', workOrderId: 'wo-1' });
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        workOrder: {
          findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }),
        },
        workOrderService: {
          findFirst: jest.fn().mockResolvedValue({ id: 'srv-1' }),
        },
        workOrderServiceLabor: {
          findFirst: laborFindFirst,
          updateMany: jest.fn(),
        },
        timeEntry: {
          findFirst: jest.fn().mockResolvedValue(null),
          create,
          update: jest.fn(),
        },
      }),
    );

    await service.startOwn('tenant-1', 'user-1', {
      workOrderId: 'wo-1',
      workOrderServiceId: 'srv-1',
      workOrderServiceLaborId: 'labor-1',
    });

    expect(laborFindFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({
        tenantId: 'tenant-1',
        id: 'labor-1',
        workOrderId: 'wo-1',
      }),
      select: expect.any(Object),
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          workOrderServiceLaborId: 'labor-1',
        }),
      }),
    );
  });

  it('moves a legacy entry without service to the main service on edit', async () => {
    prismaMock.timeEntry.findFirst.mockResolvedValue({
      id: 'te-1',
      workOrderId: 'wo-1',
      workOrderServiceId: null,
      userId: 'user-1',
      startedAt: new Date('2026-06-01T08:00:00.000Z'),
      finishedAt: new Date('2026-06-01T09:00:00.000Z'),
      notes: null,
    });
    prismaMock.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      invoicedAt: null,
    });
    const update = jest
      .fn()
      .mockResolvedValue({ id: 'te-1', workOrderServiceId: 'srv-main' });
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        workOrderService: {
          findFirst: jest.fn().mockResolvedValue({ id: 'srv-main' }),
        },
        timeEntry: { update },
      }),
    );

    await service.adminUpdate('tenant-1', 'te-1', Role.ADMIN, {
      workOrderServiceId: null,
    });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ workOrderServiceId: 'srv-main' }),
      }),
    );

    expect(metricsMock.recalculateForWorkOrder).toHaveBeenCalledWith(
      'tenant-1',
      'wo-1',
      expect.any(Object),
      expect.any(Date),
    );
  });

  it('rejects stopping entries from another user without management role', async () => {
    prismaMock.timeEntry.findFirst.mockResolvedValue({
      id: 'te-1',
      userId: 'other-user',
      workOrderId: 'wo-1',
      finishedAt: null,
    });

    await expect(
      service.stopEntry('tenant-1', 'te-1', 'user-1', Role.MECHANIC),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects stopping an entry whose work order is invoiced', async () => {
    prismaMock.timeEntry.findFirst.mockResolvedValue({
      id: 'te-1',
      userId: 'user-1',
      workOrderId: 'wo-1',
      finishedAt: null,
    });
    prismaMock.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      invoicedAt: new Date('2026-06-20T10:00:00.000Z'),
    });
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback(prismaMock),
    );

    await expect(
      service.stopEntry('tenant-1', 'te-1', 'user-1', Role.MECHANIC),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMock.timeEntry.update).not.toHaveBeenCalled();
    expect(metricsMock.recalculateForWorkOrder).not.toHaveBeenCalled();
  });

  it('throws when deleting an entry outside tenant scope', async () => {
    prismaMock.timeEntry.findFirst.mockResolvedValue(null);

    await expect(
      service.adminDelete('tenant-1', 'te-missing', Role.ADMIN),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
