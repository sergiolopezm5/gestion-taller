import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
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
    },
    $transaction: jest.fn(),
  };

  const metricsMock = {
    recalculateForWorkOrder: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TimeEntriesService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: WorkOrderTimeMetricsService, useValue: metricsMock },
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
      }),
    );
  });

  it('requires a service for new self-started time entries', async () => {
    await expect(
      service.startOwn('tenant-1', 'user-1', {
        workOrderId: 'wo-1',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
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
          create: jest.fn().mockResolvedValue({ id: 'te-1', workOrderId: 'wo-1' }),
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

  it('allows editing legacy entries without assigning a service', async () => {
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
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        workOrderService: {
          findFirst: jest.fn(),
        },
        timeEntry: {
          update: jest.fn().mockResolvedValue({ id: 'te-1', workOrderServiceId: null }),
        },
      }),
    );

    await service.adminUpdate('tenant-1', 'te-1', Role.ADMIN, {
      workOrderServiceId: null,
    });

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

  it('throws when deleting an entry outside tenant scope', async () => {
    prismaMock.timeEntry.findFirst.mockResolvedValue(null);

    await expect(
      service.adminDelete('tenant-1', 'te-missing', Role.ADMIN),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
