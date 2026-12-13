import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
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

  describe('deleteService (T-0054)', () => {
    function txFor(opts: { isDefault?: boolean; remaining?: number } = {}) {
      const tx = {
        workOrder: {
          findFirst: jest
            .fn()
            .mockResolvedValue({ id: 'wo-1', invoicedAt: null }),
        },
        workOrderService: {
          findFirst: jest.fn((args: any) =>
            args.where.isDefault
              ? Promise.resolve({
                  id: 'srv-main',
                  name: '',
                  description: null,
                  note: null,
                  serviceTemplateId: null,
                  estimatedMinutes: 0,
                })
              : Promise.resolve({
                  id: 'srv-1',
                  isDefault: opts.isDefault ?? false,
                }),
          ),
          count: jest.fn().mockResolvedValue((opts.remaining ?? 2) + 1),
          deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        workOrderServiceLabor: {
          findMany: jest.fn().mockResolvedValue([{ id: 'lab-1' }]),
          count: jest.fn().mockResolvedValue(4),
          updateMany: jest.fn(),
        },
        workOrderPart: {
          findMany: jest.fn().mockResolvedValue([{ id: 'part-1' }]),
          count: jest.fn().mockResolvedValue(2),
          updateMany: jest.fn(),
        },
        timeEntry: { updateMany: jest.fn() },
      };
      prismaMock.$transaction = jest.fn((cb: any) => cb(tx));
      return tx;
    }

    it('does not delete the main service (409)', async () => {
      txFor({ isDefault: true });
      await expect(
        service.deleteService('tenant-1', 'wo-1', 'srv-1'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('moves labors, parts and time entries to the main service by default', async () => {
      const tx = txFor();
      await service.deleteService('tenant-1', 'wo-1', 'srv-1');

      expect(tx.workOrderServiceLabor.updateMany).toHaveBeenCalledWith({
        where: { id: 'lab-1', workOrderId: 'wo-1', tenantId: 'tenant-1' },
        data: { serviceId: 'srv-main', position: 4 },
      });
      expect(tx.workOrderPart.updateMany).toHaveBeenCalledWith({
        where: { id: 'part-1', workOrderId: 'wo-1', tenantId: 'tenant-1' },
        data: { serviceId: 'srv-main', position: 2 },
      });
      expect(tx.timeEntry.updateMany).toHaveBeenCalledWith({
        where: {
          workOrderId: 'wo-1',
          workOrderServiceId: 'srv-1',
          tenantId: 'tenant-1',
        },
        data: { workOrderServiceId: 'srv-main' },
      });
      expect(tx.workOrderService.deleteMany).toHaveBeenCalled();
      expect(metricsMock.recalculateForWorkOrder).toHaveBeenCalledWith(
        'tenant-1',
        'wo-1',
        tx,
      );
    });

    it('moves lines to General with 2 or more remaining services', async () => {
      const tx = txFor({ remaining: 2 });
      await service.deleteService('tenant-1', 'wo-1', 'srv-1', 'general');

      expect(tx.workOrderServiceLabor.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { serviceId: null, position: 4 } }),
      );
      // Los fichajes nunca van a General.
      expect(tx.timeEntry.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { workOrderServiceId: 'srv-main' } }),
      );
    });

    it('sends lines to the main service when only one service remains', async () => {
      const tx = txFor({ remaining: 1 });
      await service.deleteService('tenant-1', 'wo-1', 'srv-1', 'general');

      expect(tx.workOrderServiceLabor.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { serviceId: 'srv-main', position: 4 },
        }),
      );
    });
  });

  it('fills an empty main service instead of creating a second one (T-0054)', async () => {
    const tx = {
      workOrder: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'wo-1', invoicedAt: null }),
      },
      workOrderService: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'srv-main',
          name: '',
          description: null,
          note: null,
          serviceTemplateId: null,
          estimatedMinutes: 0,
        }),
        findFirstOrThrow: jest
          .fn()
          .mockResolvedValue({ id: 'srv-main', name: 'Frenos' }),
        updateMany: jest.fn(),
        create: jest.fn(),
      },
      workOrderServiceLabor: { count: jest.fn().mockResolvedValue(0) },
      workOrderPart: { count: jest.fn().mockResolvedValue(0) },
      timeEntry: { count: jest.fn().mockResolvedValue(0) },
    };
    prismaMock.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      invoicedAt: null,
    });
    prismaMock.$transaction = jest.fn((cb: any) => cb(tx));

    const result = await service.createService('tenant-1', 'wo-1', {
      name: ' Frenos ',
    });

    expect(result).toMatchObject({ id: 'srv-main' });
    expect(tx.workOrderService.create).not.toHaveBeenCalled();
    expect(tx.workOrderService.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'srv-main', workOrderId: 'wo-1', tenantId: 'tenant-1' },
        data: expect.objectContaining({ name: 'Frenos' }),
      }),
    );
  });

  it('only the main service can be left without a name (T-0054)', async () => {
    prismaMock.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      invoicedAt: null,
    });
    prismaMock.workOrderService.findFirst.mockResolvedValue({
      id: 'srv-2',
      isDefault: false,
    });

    await expect(
      service.updateService('tenant-1', 'wo-1', 'srv-2', { name: '  ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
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
          // 3 servicios: sin `serviceId` la M.O. queda en «General de la OT».
          workOrderService: { count: jest.fn().mockResolvedValue(3) },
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
          // 3 servicios: sin `serviceId` la M.O. queda en «General de la OT».
          workOrderService: { count: jest.fn().mockResolvedValue(3) },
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
          // 3 servicios: sin `serviceId` la M.O. queda en «General de la OT».
          workOrderService: { count: jest.fn().mockResolvedValue(3) },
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
