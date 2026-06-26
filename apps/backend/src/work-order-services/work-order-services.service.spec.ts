import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import { WorkOrderServicesService } from './work-order-services.service';

describe('WorkOrderServicesService', () => {
  let service: WorkOrderServicesService;

  const prismaMock = {
    workOrder: { findFirst: jest.fn() },
    workOrderService: {
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
    },
    workOrderServiceLabor: {
      count: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
    },
    workOrderPart: {
      count: jest.fn(),
    },
    user: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  const metricsMock = {
    recalculateForWorkOrder: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkOrderServicesService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: WorkOrderTimeMetricsService, useValue: metricsMock },
      ],
    }).compile();

    service = module.get<WorkOrderServicesService>(WorkOrderServicesService);
  });

  it('blocks service delete when it has associated labors or parts', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    prismaMock.workOrderService.findFirst.mockResolvedValue({ id: 'srv-1' });
    prismaMock.workOrderServiceLabor.count.mockResolvedValue(1);
    prismaMock.workOrderPart.count.mockResolvedValue(0);

    await expect(
      service.deleteService('tenant-1', 'wo-1', 'srv-1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('blocks labor delete when it has parts', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    prismaMock.workOrderService.findFirst.mockResolvedValue({ id: 'srv-1' });
    prismaMock.workOrderServiceLabor.findFirst.mockResolvedValue({
      id: 'lab-1',
    });
    prismaMock.workOrderPart.count.mockResolvedValue(2);

    await expect(
      service.deleteLabor('tenant-1', 'wo-1', 'srv-1', 'lab-1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('is tenant-safe when service is outside tenant/work-order', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    prismaMock.workOrderService.findFirst.mockResolvedValue(null);

    await expect(
      service.listLabors('tenant-1', 'wo-1', 'srv-other'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates an extra work-order labor without service association', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    prismaMock.$transaction = jest
      .fn()
      .mockImplementation(async (callback: any) =>
        callback({
          workOrderServiceLabor: {
            count: jest.fn().mockResolvedValue(0),
            create: jest
              .fn()
              .mockResolvedValue({ id: 'lab-1', serviceId: null }),
          },
        }),
      );

    await service.createWorkOrderLabor('tenant-1', 'wo-1', {
      name: 'Extra labor',
      status: 'PENDING',
    });

    expect(prismaMock.$transaction).toHaveBeenCalled();
    expect(metricsMock.recalculateForWorkOrder).toHaveBeenCalledWith(
      'tenant-1',
      'wo-1',
    );
  });

  it('calculates labor subtotal from hourly rate, billed minutes and discount', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    const create = jest
      .fn()
      .mockResolvedValue({ id: 'lab-1', serviceId: null });
    prismaMock.$transaction = jest
      .fn()
      .mockImplementation(async (callback: any) =>
        callback({
          workOrderServiceLabor: {
            count: jest.fn().mockResolvedValue(0),
            create,
          },
        }),
      );

    await service.createWorkOrderLabor('tenant-1', 'wo-1', {
      name: 'Diagnosis',
      status: 'PENDING',
      billedMinutes: 90,
      rateSnapshot: '40',
      discountAmount: '10',
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subtotalSnapshot: expect.objectContaining({
            toString: expect.any(Function),
          }),
        }),
      }),
    );
    const subtotal = create.mock.calls[0][0].data.subtotalSnapshot;
    expect(subtotal.toString()).toBe('50');
  });

  it('stores percentage and derives labor discount amount', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });
    const create = jest
      .fn()
      .mockResolvedValue({ id: 'lab-1', serviceId: null });
    prismaMock.$transaction = jest
      .fn()
      .mockImplementation(async (callback: any) =>
        callback({
          workOrderServiceLabor: {
            count: jest.fn().mockResolvedValue(0),
            create,
          },
        }),
      );

    await service.createWorkOrderLabor('tenant-1', 'wo-1', {
      name: 'Diagnosis',
      billedMinutes: 90,
      rateSnapshot: '40',
      discountPercent: '25',
    });

    const data = create.mock.calls[0][0].data;
    expect(data.discountPercent.toString()).toBe('25');
    expect(data.discountAmount.toString()).toBe('15');
    expect(data.subtotalSnapshot.toString()).toBe('45');
  });
});
