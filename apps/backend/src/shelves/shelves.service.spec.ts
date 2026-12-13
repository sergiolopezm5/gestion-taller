import { ConflictException } from '@nestjs/common';
import { Prisma, WorkOrderStatus } from '@prisma/client';
import { ShelvesService } from './shelves.service';

function createMocks() {
  const prisma = {
    $transaction: jest.fn(),
    workOrder: { findFirst: jest.fn() },
    stagingSlot: { findFirst: jest.fn(), findMany: jest.fn() },
    workOrderStagingAssignment: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
  };
  prisma.$transaction.mockImplementation(
    (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
  );
  const service = new ShelvesService(prisma as never);
  return { service, prisma };
}

function uniqueError() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

describe('ShelvesService', () => {
  describe('assignFirstFree', () => {
    it('assigns the first free shelf in natural code order', async () => {
      const { service, prisma } = createMocks();
      prisma.workOrderStagingAssignment.findFirst.mockResolvedValue(null);
      prisma.stagingSlot.findMany.mockResolvedValue([
        { id: 's10', code: 'E-10' },
        { id: 's2', code: 'E-2' },
      ]);
      prisma.workOrderStagingAssignment.create.mockResolvedValue({ id: 'a1' });

      await service.assignFirstFree('t1', 'wo-1');

      expect(prisma.workOrderStagingAssignment.create).toHaveBeenCalledTimes(1);
      expect(
        prisma.workOrderStagingAssignment.create.mock.calls[0][0].data,
      ).toMatchObject({
        tenantId: 't1',
        workOrderId: 'wo-1',
        stagingSlotId: 's2',
      });
    });

    it('tries the next shelf when another order took it at the same time', async () => {
      const { service, prisma } = createMocks();
      prisma.workOrderStagingAssignment.findFirst.mockResolvedValue(null);
      prisma.stagingSlot.findMany.mockResolvedValue([
        { id: 'a', code: 'A' },
        { id: 'b', code: 'B' },
      ]);
      prisma.workOrderStagingAssignment.create
        .mockRejectedValueOnce(uniqueError())
        .mockResolvedValueOnce({ id: 'a2' });

      await expect(service.assignFirstFree('t1', 'wo-1')).resolves.toEqual({
        id: 'a2',
      });
      expect(
        prisma.workOrderStagingAssignment.create.mock.calls[1][0].data
          .stagingSlotId,
      ).toBe('b');
    });

    it('does nothing when there is no free shelf or the order already has one', async () => {
      const { service, prisma } = createMocks();
      prisma.workOrderStagingAssignment.findFirst.mockResolvedValueOnce(null);
      prisma.stagingSlot.findMany.mockResolvedValue([]);
      await expect(service.assignFirstFree('t1', 'wo-1')).resolves.toBeNull();

      prisma.workOrderStagingAssignment.findFirst.mockResolvedValueOnce({
        id: 'existing',
      });
      await expect(service.assignFirstFree('t1', 'wo-1')).resolves.toEqual({
        id: 'existing',
      });
      expect(prisma.workOrderStagingAssignment.create).not.toHaveBeenCalled();
    });

    it('never throws', async () => {
      const { service, prisma } = createMocks();
      prisma.workOrderStagingAssignment.findFirst.mockRejectedValue(
        new Error('db down'),
      );
      await expect(service.assignFirstFree('t1', 'wo-1')).resolves.toBeNull();
    });
  });

  describe('assign', () => {
    function arrange(occupant: unknown) {
      const mocks = createMocks();
      mocks.prisma.workOrder.findFirst.mockResolvedValue({
        id: 'wo-1',
        status: WorkOrderStatus.RECEIVED,
        invoicedAt: null,
      });
      mocks.prisma.stagingSlot.findFirst.mockResolvedValue({ id: 'b' });
      mocks.prisma.workOrderStagingAssignment.findFirst.mockResolvedValue(
        occupant,
      );
      mocks.prisma.workOrderStagingAssignment.create.mockResolvedValue({
        id: 'new',
      });
      return mocks;
    }
    const occupant = {
      id: 'other',
      stagingSlot: { code: 'B' },
      workOrder: { internalNumber: 'RO26-000003' },
    };

    it('refuses an occupied shelf unless forced', async () => {
      const { service, prisma } = arrange(occupant);
      await expect(
        service.assign('t1', 'wo-1', { stagingSlotId: 'b' }),
      ).rejects.toThrow(
        new ConflictException(
          'La estantería B está asignada a la OT RO26-000003',
        ),
      );
      expect(prisma.workOrderStagingAssignment.create).not.toHaveBeenCalled();
    });

    it('moves an occupied shelf to this order when forced', async () => {
      const { service, prisma } = arrange(occupant);
      await service.assign('t1', 'wo-1', { stagingSlotId: 'b', force: true });
      expect(prisma.workOrderStagingAssignment.updateMany).toHaveBeenCalledWith(
        {
          where: { id: 'other', releasedAt: null, tenantId: 't1' },
          data: { releasedAt: expect.any(Date) },
        },
      );
      expect(prisma.workOrderStagingAssignment.create).toHaveBeenCalled();
    });
  });

  describe('work order invoiced', () => {
    function arrangeInvoiced() {
      const mocks = createMocks();
      mocks.prisma.workOrder.findFirst.mockResolvedValue({
        id: 'wo-1',
        invoicedAt: new Date('2026-06-20T10:00:00.000Z'),
      });
      return mocks;
    }
    const invoicedMessage = 'La orden está facturada y no se puede modificar';

    it('release returns 409', async () => {
      const { service, prisma } = arrangeInvoiced();
      await expect(service.release('t1', 'wo-1')).rejects.toThrow(
        new ConflictException(invoicedMessage),
      );
      expect(
        prisma.workOrderStagingAssignment.updateMany,
      ).not.toHaveBeenCalled();
    });

    it('updateAssignment returns 409', async () => {
      const { service, prisma } = arrangeInvoiced();
      await expect(
        service.updateAssignment('t1', 'wo-1', { needsReview: true }),
      ).rejects.toThrow(new ConflictException(invoicedMessage));
      expect(
        prisma.workOrderStagingAssignment.updateMany,
      ).not.toHaveBeenCalled();
    });

    it('addPickupNote returns 409', async () => {
      const { service, prisma } = arrangeInvoiced();
      await expect(
        service.addPickupNote(
          't1',
          { userId: 'u1', role: 'ADMIN' } as never,
          'wo-1',
          { note: 'x' },
        ),
      ).rejects.toThrow(new ConflictException(invoicedMessage));
      expect(
        prisma.workOrderStagingAssignment.updateMany,
      ).not.toHaveBeenCalled();
    });
  });
});
