import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderTimeMetricsService } from './work-order-time-metrics.service';

describe('WorkOrderTimeMetricsService', () => {
  let service: WorkOrderTimeMetricsService;

  const prismaMock = {
    workOrder: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    workOrderService: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    workOrderServiceLabor: {
      findMany: jest.fn(),
    },
    timeEntry: {
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkOrderTimeMetricsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<WorkOrderTimeMetricsService>(
      WorkOrderTimeMetricsService,
    );
  });

  it('recalculates OT and service totals from labors and time entries', async () => {
    const now = new Date('2026-06-01T10:30:00.000Z');

    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    prismaMock.workOrderService.findMany.mockResolvedValue([
      { id: 'srv-1', estimatedMinutes: 80 },
      { id: 'srv-2', estimatedMinutes: 40 },
    ]);
    prismaMock.workOrderServiceLabor.findMany.mockResolvedValue([
      { serviceId: 'srv-1', estimatedMinutes: 60, billedMinutes: 75 },
      { serviceId: 'srv-1', estimatedMinutes: 15, billedMinutes: 0 },
      { serviceId: 'srv-2', estimatedMinutes: 30, billedMinutes: 30 },
      { serviceId: null, estimatedMinutes: 20, billedMinutes: 45 },
    ]);
    prismaMock.timeEntry.findMany.mockResolvedValue([
      {
        workOrderServiceId: 'srv-1',
        startedAt: new Date('2026-06-01T08:00:00.000Z'),
        finishedAt: new Date('2026-06-01T09:00:00.000Z'),
      },
      {
        workOrderServiceId: 'srv-2',
        startedAt: new Date('2026-06-01T09:00:00.000Z'),
        finishedAt: null,
      },
      {
        workOrderServiceId: null,
        startedAt: new Date('2026-06-01T10:00:00.000Z'),
        finishedAt: new Date('2026-06-01T10:20:00.000Z'),
      },
    ]);

    const result = await service.recalculateForWorkOrder(
      'tenant-1',
      'wo-1',
      undefined,
      now,
    );

    expect(result).toEqual({
      estimatedMinutes: 140,
      billedMinutes: 150,
      workedMinutes: 170,
    });
    expect(prismaMock.workOrder.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 'tenant-1', id: 'wo-1' }),
      data: result,
    });
    expect(prismaMock.workOrderService.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          id: 'srv-1',
          workOrderId: 'wo-1',
        }),
        data: {
          billedMinutes: 75,
          workedMinutes: 60,
        },
      }),
    );
    expect(prismaMock.workOrderService.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          id: 'srv-2',
          workOrderId: 'wo-1',
        }),
        data: {
          billedMinutes: 30,
          workedMinutes: 90,
        },
      }),
    );
  });

  it('counts a General labor (no service) only in the work order estimate, never in a service (T-0054)', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    prismaMock.workOrderService.findMany.mockResolvedValue([
      { id: 'srv-main', estimatedMinutes: 0 },
      { id: 'srv-2', estimatedMinutes: 30 },
    ]);
    prismaMock.workOrderServiceLabor.findMany.mockResolvedValue([
      { serviceId: null, estimatedMinutes: 45, billedMinutes: 60 },
      { serviceId: 'srv-2', estimatedMinutes: 30, billedMinutes: 30 },
    ]);
    // El fichaje sobre la M.O. de General va al principal (nunca a null).
    prismaMock.timeEntry.findMany.mockResolvedValue([
      {
        workOrderServiceId: 'srv-main',
        startedAt: new Date('2026-06-01T08:00:00.000Z'),
        finishedAt: new Date('2026-06-01T08:50:00.000Z'),
      },
    ]);

    const result = await service.recalculateForWorkOrder('tenant-1', 'wo-1');

    expect(result).toEqual({
      estimatedMinutes: 30 + 45,
      billedMinutes: 90,
      workedMinutes: 50,
    });
    const byService = Object.fromEntries(
      prismaMock.workOrderService.updateMany.mock.calls.map(([args]: any) => [
        args.where.id,
        args.data,
      ]),
    );
    expect(byService['srv-main']).toEqual({
      billedMinutes: 0,
      workedMinutes: 50,
    });
    expect(byService['srv-2']).toEqual({ billedMinutes: 30, workedMinutes: 0 });
  });

  it('keeps in the work order estimate the labor that lands on the principal by default (T-0054)', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    // Principal sin estimación propia con dos M.O. estimadas, y un servicio cuya estimación
    // (plantilla) ya cubre la de sus M.O.: no se cuenta dos veces.
    prismaMock.workOrderService.findMany.mockResolvedValue([
      { id: 'srv-main', estimatedMinutes: 0 },
      { id: 'srv-2', estimatedMinutes: 60 },
    ]);
    prismaMock.workOrderServiceLabor.findMany.mockResolvedValue([
      { serviceId: 'srv-main', estimatedMinutes: 30, billedMinutes: 0 },
      { serviceId: 'srv-main', estimatedMinutes: 20, billedMinutes: 0 },
      { serviceId: 'srv-2', estimatedMinutes: 45, billedMinutes: 0 },
    ]);
    prismaMock.timeEntry.findMany.mockResolvedValue([]);

    const result = await service.recalculateForWorkOrder('tenant-1', 'wo-1');

    expect(result.estimatedMinutes).toBe(50 + 60);
  });

  it('throws when the work order does not exist in tenant scope', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue(null);

    await expect(
      service.recalculateForWorkOrder('tenant-1', 'wo-missing'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
