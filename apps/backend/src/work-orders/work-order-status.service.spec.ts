import { BadRequestException, ConflictException } from '@nestjs/common';
import { WorkOrderStatus, WorkOrderStatusChangeSource } from '@prisma/client';
import { WORK_ORDER_STATUS_ORDER } from './lib/work-order-status';
import { WorkOrderStatusService } from './work-order-status.service';

function createPrismaMock() {
  const prisma = {
    $transaction: jest.fn(),
    workOrder: { findFirst: jest.fn(), updateMany: jest.fn() },
    workOrderColumn: { findMany: jest.fn(), createMany: jest.fn() },
    workOrderStagingAssignment: { updateMany: jest.fn() },
    workOrderStatusHistory: { create: jest.fn(), findMany: jest.fn() },
  };
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) =>
    cb(prisma),
  );
  prisma.workOrderColumn.findMany.mockResolvedValue(
    WORK_ORDER_STATUS_ORDER.map((status) => ({
      id: `col-${status}`,
      mappedStatus: status,
    })),
  );
  prisma.workOrder.updateMany.mockResolvedValue({ count: 1 });
  return prisma;
}

describe('WorkOrderStatusService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: WorkOrderStatusService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new WorkOrderStatusService(prisma as never);
  });

  function mockWorkOrder(overrides: Record<string, unknown> = {}) {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      status: WorkOrderStatus.RECEIVED,
      invoicedAt: null,
      checkedInAt: new Date('2026-11-10T08:00:00Z'),
      checkedOutAt: null,
      ...overrides,
    });
  }

  it('changes status, syncs the column and records history', async () => {
    mockWorkOrder();
    const result = await service.changeStatus({
      tenantId: 't1',
      workOrderId: 'wo-1',
      toStatus: WorkOrderStatus.WAITING_PARTS,
      source: WorkOrderStatusChangeSource.MANUAL,
      userId: 'u1',
      reason: 'Falta bomba de agua',
    });

    expect(result).toEqual({
      changed: true,
      fromStatus: WorkOrderStatus.RECEIVED,
      toStatus: WorkOrderStatus.WAITING_PARTS,
    });
    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith({
      where: { id: 'wo-1', tenantId: 't1' },
      data: expect.objectContaining({
        status: WorkOrderStatus.WAITING_PARTS,
        workOrderColumnId: `col-${WorkOrderStatus.WAITING_PARTS}`,
        statusChangedAt: expect.any(Date),
      }),
    });
    expect(prisma.workOrderStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 't1',
        fromStatus: WorkOrderStatus.RECEIVED,
        toStatus: WorkOrderStatus.WAITING_PARTS,
        reason: 'Falta bomba de agua',
        userId: 'u1',
      }),
    });
  });

  it('is a no-op when the status does not change', async () => {
    mockWorkOrder();
    const result = await service.changeStatus({
      tenantId: 't1',
      workOrderId: 'wo-1',
      toStatus: WorkOrderStatus.RECEIVED,
      source: WorkOrderStatusChangeSource.MANUAL,
    });
    expect(result.changed).toBe(false);
    expect(prisma.workOrder.updateMany).not.toHaveBeenCalled();
    expect(prisma.workOrderStatusHistory.create).not.toHaveBeenCalled();
  });

  it('rejects transitions outside the normal flow unless forced', async () => {
    mockWorkOrder({ status: WorkOrderStatus.DELIVERED });
    await expect(
      service.changeStatus({
        tenantId: 't1',
        workOrderId: 'wo-1',
        toStatus: WorkOrderStatus.WAITING_PARTS,
        source: WorkOrderStatusChangeSource.MANUAL,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.changeStatus({
        tenantId: 't1',
        workOrderId: 'wo-1',
        toStatus: WorkOrderStatus.WAITING_PARTS,
        source: WorkOrderStatusChangeSource.MANUAL,
        force: true,
      }),
    ).resolves.toMatchObject({ changed: true });
  });

  it('allows automatic transitions regardless of the flow map', async () => {
    mockWorkOrder({ status: WorkOrderStatus.WAITING_PARTS });
    await expect(
      service.changeStatus({
        tenantId: 't1',
        workOrderId: 'wo-1',
        toStatus: WorkOrderStatus.PENDING_REPAIR,
        source: WorkOrderStatusChangeSource.AUTO,
      }),
    ).resolves.toMatchObject({ changed: true });
  });

  it('detects concurrent changes through expectedFromStatus', async () => {
    mockWorkOrder({ status: WorkOrderStatus.IN_PROGRESS });
    await expect(
      service.changeStatus({
        tenantId: 't1',
        workOrderId: 'wo-1',
        toStatus: WorkOrderStatus.DONE,
        source: WorkOrderStatusChangeSource.BOARD,
        expectedFromStatus: WorkOrderStatus.RECEIVED,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects changes on invoiced work orders', async () => {
    mockWorkOrder({ invoicedAt: new Date() });
    await expect(
      service.changeStatus({
        tenantId: 't1',
        workOrderId: 'wo-1',
        toStatus: WorkOrderStatus.IN_PROGRESS,
        source: WorkOrderStatusChangeSource.MANUAL,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('registers check-out and releases the shelf when delivered', async () => {
    mockWorkOrder({ status: WorkOrderStatus.DONE });
    await service.changeStatus({
      tenantId: 't1',
      workOrderId: 'wo-1',
      toStatus: WorkOrderStatus.DELIVERED,
      source: WorkOrderStatusChangeSource.MANUAL,
    });
    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ checkedOutAt: expect.any(Date) }),
      }),
    );
    expect(prisma.workOrderStagingAssignment.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ workOrderId: 'wo-1', releasedAt: null }),
      data: { releasedAt: expect.any(Date) },
    });
  });

  it('clears check-out when a delivered work order is reopened', async () => {
    mockWorkOrder({
      status: WorkOrderStatus.DELIVERED,
      checkedOutAt: new Date(),
    });
    await service.changeStatus({
      tenantId: 't1',
      workOrderId: 'wo-1',
      toStatus: WorkOrderStatus.DONE,
      source: WorkOrderStatusChangeSource.MANUAL,
    });
    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ checkedOutAt: null }),
      }),
    );
  });

  it('runs registered hooks inside the transaction', async () => {
    mockWorkOrder();
    const hook = jest.fn().mockResolvedValue(undefined);
    service.registerHook(hook);
    await service.changeStatus({
      tenantId: 't1',
      workOrderId: 'wo-1',
      toStatus: WorkOrderStatus.WAITING_PARTS,
      source: WorkOrderStatusChangeSource.MANUAL,
    });
    expect(hook).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        fromStatus: WorkOrderStatus.RECEIVED,
        toStatus: WorkOrderStatus.WAITING_PARTS,
      }),
    );
  });

  it('creates missing status columns for the tenant', async () => {
    prisma.workOrderColumn.findMany
      .mockResolvedValueOnce([
        { id: 'c1', mappedStatus: WorkOrderStatus.RECEIVED },
      ])
      .mockResolvedValueOnce(
        WORK_ORDER_STATUS_ORDER.map((status) => ({
          id: `col-${status}`,
          mappedStatus: status,
        })),
      );
    const map = await service.ensureStatusColumns('t1');
    expect(prisma.workOrderColumn.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    const created = prisma.workOrderColumn.createMany.mock.calls[0][0].data;
    expect(created).toHaveLength(WORK_ORDER_STATUS_ORDER.length - 1);
    expect(map.size).toBe(WORK_ORDER_STATUS_ORDER.length);
  });
});
