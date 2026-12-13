import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderPartsService } from './work-order-parts.service';

const T = 'tenant-1';
const WO = 'wo-1';
const MAIN = {
  id: 'srv-main',
  name: '',
  description: null,
  note: null,
  serviceTemplateId: null,
  estimatedMinutes: 0,
};

/**
 * Material sin M.O. ligada (T-0054): el servicio sale de `resolveLineServiceId`
 * (1 servicio -> principal, 2+ -> General) o de la M.O. si la hay.
 */
describe('WorkOrderPartsService - servicio por defecto del material (T-0054)', () => {
  let service: WorkOrderPartsService;
  const prismaMock: any = {
    workOrder: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        WorkOrderPartsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    service = module.get(WorkOrderPartsService);
  });

  function txFor(opts: {
    services: number;
    ownServiceIds?: string[];
    labor?: { id: string; serviceId: string | null } | null;
    part?: any;
  }) {
    const tx: any = {
      workOrder: {
        findFirst: jest.fn().mockResolvedValue({ id: WO, invoicedAt: null }),
      },
      workOrderService: {
        count: jest.fn().mockResolvedValue(opts.services),
        findFirst: jest.fn((args: any) => {
          if (args.where.id) {
            return Promise.resolve(
              (opts.ownServiceIds ?? []).includes(args.where.id) &&
                args.where.tenantId === T &&
                args.where.workOrderId === WO
                ? { id: args.where.id }
                : null,
            );
          }
          return Promise.resolve(MAIN);
        }),
      },
      workOrderServiceLabor: {
        findFirst: jest.fn().mockResolvedValue(opts.labor ?? null),
      },
      workOrderPart: {
        count: jest.fn().mockResolvedValue(4),
        create: jest.fn().mockResolvedValue({ id: 'part-new' }),
        findFirst: jest.fn().mockResolvedValue(opts.part ?? null),
        updateMany: jest.fn(),
      },
    };
    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));
    return tx;
  }

  const placeholder = (extra: Record<string, unknown> = {}) => ({
    isPlaceholder: true,
    placeholderLabel: 'Pastillas',
    quantity: '1',
    ...extra,
  });

  describe('create', () => {
    it('sin serviceId ni M.O. y con 1 servicio -> principal', async () => {
      const tx = txFor({ services: 1 });
      await service.create(T, WO, placeholder() as any);
      expect(tx.workOrderPart.create.mock.calls[0][0].data).toMatchObject({
        tenantId: T,
        serviceId: 'srv-main',
        laborId: null,
        position: 4,
      });
    });

    it('sin serviceId y con 2 o mas servicios -> General (null)', async () => {
      const tx = txFor({ services: 2 });
      await service.create(T, WO, placeholder() as any);
      expect(
        tx.workOrderPart.create.mock.calls[0][0].data.serviceId,
      ).toBeNull();
    });

    it('serviceId de otra OT o tenant -> 404 sin crear', async () => {
      const tx = txFor({ services: 3, ownServiceIds: ['srv-2'] });
      await expect(
        service.create(T, WO, placeholder({ serviceId: 'srv-foreign' }) as any),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.workOrderPart.create).not.toHaveBeenCalled();
    });

    it('con M.O. en General la pieza sigue a la M.O. (null) aunque haya 1 servicio', async () => {
      const tx = txFor({
        services: 1,
        labor: { id: 'lab-1', serviceId: null },
      });
      await service.create(T, WO, placeholder({ laborId: 'lab-1' }) as any);
      expect(tx.workOrderPart.create.mock.calls[0][0].data).toMatchObject({
        serviceId: null,
        laborId: 'lab-1',
      });
    });

    it('M.O. de otra OT/tenant -> 404', async () => {
      txFor({ services: 2, labor: null });
      await expect(
        service.create(T, WO, placeholder({ laborId: 'lab-foreign' }) as any),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('M.O. de un servicio distinto al indicado -> 400', async () => {
      txFor({
        services: 3,
        ownServiceIds: ['srv-2'],
        labor: { id: 'lab-1', serviceId: 'srv-9' },
      });
      await expect(
        service.create(
          T,
          WO,
          placeholder({ serviceId: 'srv-2', laborId: 'lab-1' }) as any,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    const basePart = {
      id: 'part-1',
      serviceId: 'srv-2',
      laborId: null,
      position: 1,
      quantity: 1,
      unitPriceSnapshot: null,
      discountAmount: null,
      saleDiscountPercent: null,
      costSnapshot: null,
      supplierDiscountSnapshotPercent: null,
      subtotalSnapshot: null,
      inventoryItemId: null,
      inventoryMovementId: null,
      materialId: null,
      stockEffect: 'NONE',
      isPlaceholder: true,
      placeholderLabel: 'Pastillas',
      tags: [],
      tagColors: null,
    };

    it('serviceId null con 1 servicio -> principal (no General)', async () => {
      const tx = txFor({ services: 1, part: basePart });
      await service.update(T, WO, 'part-1', { serviceId: null });
      expect(tx.workOrderPart.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'part-1', workOrderId: WO, tenantId: T },
          data: expect.objectContaining({ serviceId: 'srv-main', position: 4 }),
        }),
      );
    });

    it('serviceId null con 2 o mas servicios -> General', async () => {
      const tx = txFor({ services: 2, part: basePart });
      await service.update(T, WO, 'part-1', { serviceId: null });
      expect(tx.workOrderPart.updateMany.mock.calls[0][0].data).toMatchObject({
        serviceId: null,
        position: 4,
      });
    });

    it('mover a un servicio ajeno -> 404 sin escribir', async () => {
      const tx = txFor({
        services: 3,
        ownServiceIds: ['srv-2'],
        part: basePart,
      });
      await expect(
        service.update(T, WO, 'part-1', { serviceId: 'srv-foreign' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.workOrderPart.updateMany).not.toHaveBeenCalled();
    });
  });
});
