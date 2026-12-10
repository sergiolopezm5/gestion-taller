import { ConflictException } from '@nestjs/common';
import { PurchaseRequestsService } from './purchase-requests.service';

const INVOICED_MESSAGE = 'La orden está facturada y no se puede modificar';

function createMocks() {
  const prisma = {
    $transaction: jest.fn(),
    workOrder: { findFirst: jest.fn() },
    vehicle: { findFirst: jest.fn() },
    purchaseRequest: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    purchaseRequestLine: {
      findFirst: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  prisma.$transaction.mockImplementation(
    (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
  );
  const sequence = { next: jest.fn().mockResolvedValue('PR-2026-000001') };
  const service = new PurchaseRequestsService(
    prisma as never,
    sequence as never,
  );
  jest
    .spyOn(service as never, 'syncRequestStatuses')
    .mockResolvedValue(undefined as never);
  jest
    .spyOn(service as never, 'getOneWithTx')
    .mockResolvedValue({ id: 'pr-1' } as never);
  return { service, prisma };
}

const invoicedWorkOrder = {
  id: 'wo-inv',
  invoicedAt: new Date('2026-06-20T10:00:00.000Z'),
};

describe('PurchaseRequestsService · OT facturada', () => {
  describe('create', () => {
    it('returns 409 when the header work order is invoiced', async () => {
      const { service, prisma } = createMocks();
      prisma.workOrder.findFirst.mockResolvedValue(invoicedWorkOrder);

      await expect(
        service.create('t1', {
          workOrderId: 'wo-inv',
          lines: [{ description: 'Filtro', quantity: '1' }],
        } as never),
      ).rejects.toThrow(new ConflictException(INVOICED_MESSAGE));
      expect(prisma.purchaseRequest.create).not.toHaveBeenCalled();
    });

    it('returns 409 when a line work order is invoiced', async () => {
      const { service, prisma } = createMocks();
      prisma.workOrder.findFirst.mockResolvedValue(invoicedWorkOrder);

      await expect(
        service.create('t1', {
          lines: [
            { description: 'Filtro', quantity: '1', workOrderId: 'wo-inv' },
          ],
        } as never),
      ).rejects.toThrow(new ConflictException(INVOICED_MESSAGE));
      expect(prisma.purchaseRequestLine.createMany).not.toHaveBeenCalled();
    });

    it('looks the work order up scoped to the tenant', async () => {
      const { service, prisma } = createMocks();
      prisma.workOrder.findFirst.mockResolvedValue(invoicedWorkOrder);

      await service
        .create('t1', {
          workOrderId: 'wo-inv',
          lines: [{ description: 'Filtro', quantity: '1' }],
        } as never)
        .catch(() => undefined);

      for (const [arg] of prisma.workOrder.findFirst.mock.calls) {
        expect(arg.where).toMatchObject({ tenantId: 't1' });
      }
    });
  });

  describe('update', () => {
    const current = {
      id: 'pr-1',
      status: 'DRAFT',
      workOrderId: 'wo-inv',
      vehicleId: null,
      requestedAt: null,
    };

    it('returns 409 when linking the request to an invoiced work order', async () => {
      const { service, prisma } = createMocks();
      prisma.purchaseRequest.findFirst.mockResolvedValue({
        ...current,
        workOrderId: null,
      });
      prisma.workOrder.findFirst.mockResolvedValue(invoicedWorkOrder);

      await expect(
        service.update('t1', 'pr-1', { workOrderId: 'wo-inv' } as never),
      ).rejects.toThrow(new ConflictException(INVOICED_MESSAGE));
      expect(prisma.purchaseRequest.update).not.toHaveBeenCalled();
    });

    it('returns 409 when moving an existing line to an invoiced work order', async () => {
      const { service, prisma } = createMocks();
      prisma.purchaseRequest.findFirst.mockResolvedValue({
        ...current,
        workOrderId: null,
      });
      prisma.purchaseRequestLine.findFirst.mockResolvedValue({
        workOrderId: null,
      });
      prisma.workOrder.findFirst.mockResolvedValue(invoicedWorkOrder);

      await expect(
        service.update('t1', 'pr-1', {
          lines: [{ id: 'l1', workOrderId: 'wo-inv' }],
        } as never),
      ).rejects.toThrow(new ConflictException(INVOICED_MESSAGE));
      expect(prisma.purchaseRequestLine.updateMany).not.toHaveBeenCalled();
    });

    it('allows updating a request already linked to the work order without changing it', async () => {
      const { service, prisma } = createMocks();
      prisma.purchaseRequest.findFirst.mockResolvedValue(current);
      // ensureLinksExist de la OT actual (existe, facturada)
      prisma.workOrder.findFirst.mockResolvedValue(invoicedWorkOrder);
      prisma.purchaseRequestLine.findFirst.mockResolvedValue({
        workOrderId: 'wo-inv',
      });
      prisma.purchaseRequestLine.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.update('t1', 'pr-1', {
          notes: 'nota',
          workOrderId: 'wo-inv',
          lines: [{ id: 'l1', workOrderId: 'wo-inv', notes: 'x' }],
        } as never),
      ).resolves.toEqual({ id: 'pr-1' });
      expect(prisma.purchaseRequest.update).toHaveBeenCalled();
      expect(prisma.purchaseRequestLine.updateMany).toHaveBeenCalled();
    });
  });
});
