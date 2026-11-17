import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  Role,
  WorkOrderServiceLaborStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { WorkshopBoardService } from './workshop-board.service';

describe('WorkshopBoardService', () => {
  const prismaMock: any = {
    workOrderServiceLabor: { findMany: jest.fn(), findFirst: jest.fn() },
    workshopBoardDay: { findUnique: jest.fn() },
    tenantSettings: { findUnique: jest.fn() },
    user: { findMany: jest.fn() },
    workOrder: { findFirst: jest.fn() },
    stagingSlot: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  const metricsMock = { recalculateForWorkOrder: jest.fn() };
  let service: WorkshopBoardService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new WorkshopBoardService(prismaMock, metricsMock as any);
  });

  it('filters backlog and nested work orders by tenant', async () => {
    prismaMock.workOrderServiceLabor.findMany.mockResolvedValue([]);

    await service.getBacklog('tenant-1');

    expect(prismaMock.workOrderServiceLabor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          plannedDate: null,
          workOrder: { is: expect.objectContaining({ tenantId: 'tenant-1' }) },
        }),
      }),
    );
  });

  it('does not let a mechanic start another mechanic labor', async () => {
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        workOrderServiceLabor: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'labor-1',
            workOrderId: 'wo-1',
            serviceId: 'service-1',
            mechanicId: 'mechanic-2',
            status: WorkOrderServiceLaborStatus.PENDING,
            workOrder: { status: WorkOrderStatus.IN_PROGRESS },
          }),
        },
      }),
    );

    await expect(
      service.startLabor(
        'tenant-1',
        { userId: 'mechanic-1', tenantId: 'tenant-1', role: Role.MECHANIC },
        'labor-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a stale plan revision before changing labor rows', async () => {
    const updateMany = jest.fn();
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        user: {
          findMany: jest.fn().mockResolvedValue([{ id: 'mechanic-1' }]),
        },
        workOrderServiceLabor: {
          findMany: jest.fn().mockResolvedValue([{ id: 'labor-1' }]),
          updateMany,
        },
        workshopBoardDay: {
          findUnique: jest.fn().mockResolvedValue({ id: 'day-1', revision: 4 }),
        },
      }),
    );

    await expect(
      service.updatePlan('tenant-1', {
        date: '2026-09-22',
        expectedRevision: 3,
        queues: [{ mechanicId: 'mechanic-1', laborIds: ['labor-1'] }],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('returns not found when assigning a slot to a work order from another tenant', async () => {
    prismaMock.$transaction.mockImplementation(async (callback: any) =>
      callback({
        workOrder: { findFirst: jest.fn().mockResolvedValue(null) },
        stagingSlot: {
          findFirst: jest.fn().mockResolvedValue({ id: 'slot-1' }),
        },
      }),
    );

    await expect(
      service.assignStagingSlot('tenant-1', 'foreign-work-order', {
        stagingSlotId: 'slot-1',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
