import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderPartsService } from './work-order-parts.service';

describe('WorkOrderPartsService', () => {
  let service: WorkOrderPartsService;

  const prismaMock = {
    workOrder: { findFirst: jest.fn() },
    workOrderPart: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkOrderPartsService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    service = module.get<WorkOrderPartsService>(WorkOrderPartsService);
  });

  it('creates part with inventory movement and stock consume', async () => {
    const tx = {
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
      workOrderService: {
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
      workOrderServiceLabor: { findFirst: jest.fn() },
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({ allowNegativeStock: false }),
      },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          materialId: 'mat-1',
          onHand: 10,
          reserved: 0,
          material: {
            id: 'mat-1',
            sku: 'SKU-1',
            name: 'Filtro aceite',
            brand: 'Brand',
            unit: 'ud',
          },
        }),
        update: jest.fn().mockResolvedValue({ id: 'inv-1' }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mov-1' }),
      },
      workOrderPart: {
        count: jest.fn().mockResolvedValue(0),
        create: jest
          .fn()
          .mockResolvedValue({ id: 'part-1', inventoryMovementId: 'mov-1' }),
      },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await service.create('tenant-1', 'wo-1', {
      inventoryItemId: 'inv-1',
      quantity: '2',
      tags: [' motor ', 'motor', ''],
    });

    expect(tx.inventoryItem.update).toHaveBeenCalled();
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        materialId: 'mat-1',
        inventoryItemId: 'inv-1',
        reason: 'WORKORDER_CONSUME',
      }),
    });
    expect(tx.workOrderPart.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          inventoryItemId: 'inv-1',
          inventoryMovementId: 'mov-1',
          nameSnapshot: 'Filtro aceite',
          referenceSnapshot: 'SKU-1',
          stockEffect: 'CONSUME',
          tags: ['motor'],
        }),
      }),
    );
  });

  it('reverts stock when deleting inventory-backed part', async () => {
    const tx = {
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
      workOrderPart: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'part-1',
          inventoryItemId: 'inv-1',
          inventoryMovementId: 'mov-origin',
          stockEffect: 'CONSUME',
          quantity: 2,
        }),
        delete: jest.fn().mockResolvedValue({ id: 'part-1' }),
      },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          materialId: 'mat-1',
          onHand: 5,
          reserved: 0,
        }),
        update: jest.fn().mockResolvedValue({ id: 'inv-1', onHand: 7 }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mov-revert' }),
      },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await service.remove('tenant-1', 'wo-1', 'part-1');

    expect(tx.inventoryItem.update).toHaveBeenCalled();
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        materialId: 'mat-1',
        inventoryItemId: 'inv-1',
        reason: 'WORKORDER_REVERT',
      }),
    });
    expect(tx.workOrderPart.delete).toHaveBeenCalledWith({
      where: { id: 'part-1' },
    });
  });

  it('is tenant-safe when work order does not belong to tenant', async () => {
    const tx = {
      workOrder: { findFirst: jest.fn().mockResolvedValue(null) },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await expect(
      service.create('tenant-1', 'wo-other', {
        quantity: '1',
        nameSnapshot: 'pieza',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('switches material: reverts old item stock and consumes the new one', async () => {
    const part = {
      id: 'part-1',
      workOrderId: 'wo-1',
      serviceId: null,
      laborId: null,
      inventoryItemId: 'inv-1',
      materialId: 'mat-1',
      inventoryMovementId: 'mov-origin',
      stockEffect: 'CONSUME',
      isPlaceholder: false,
      placeholderLabel: null,
      placeholderRequired: true,
      position: 0,
      quantity: 2,
      unitPriceSnapshot: null,
      discountAmount: null,
      saleDiscountPercent: null,
      costSnapshot: null,
      supplierDiscountSnapshotPercent: null,
      nameSnapshot: 'Filtro aceite',
      referenceSnapshot: 'SKU-1',
      unit: 'ud',
      subtotalSnapshot: null,
      tags: [],
      tagColors: null,
    };

    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
      workOrderService: {
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
      workOrderServiceLabor: { findFirst: jest.fn() },
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({ allowNegativeStock: false }),
      },
      inventoryItem: {
        findFirst: jest.fn().mockImplementation(({ where }: any) => {
          if (where.id === 'inv-1') {
            return Promise.resolve({
              id: 'inv-1',
              materialId: 'mat-1',
              onHand: 8,
              reserved: 0,
            });
          }
          if (where.id === 'inv-2') {
            return Promise.resolve({
              id: 'inv-2',
              materialId: 'mat-2',
              onHand: 5,
              reserved: 0,
              material: {
                id: 'mat-2',
                sku: 'SKU-2',
                name: 'Bujia',
                brand: 'B',
                unit: 'ud',
              },
            });
          }
          return Promise.resolve(null);
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mov-new' }),
      },
      workOrderPart: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(part)
          .mockResolvedValueOnce({
            ...part,
            inventoryItemId: 'inv-2',
            materialId: 'mat-2',
          }),
        updateMany,
      },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await service.update('tenant-1', 'wo-1', 'part-1', {
      inventoryItemId: 'inv-2',
      quantity: '2',
    });

    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        materialId: 'mat-1',
        inventoryItemId: 'inv-1',
        reason: 'WORKORDER_REVERT',
      }),
    });
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        materialId: 'mat-2',
        inventoryItemId: 'inv-2',
        reason: 'WORKORDER_CONSUME',
      }),
    });
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          inventoryItemId: 'inv-2',
          materialId: 'mat-2',
          stockEffect: 'CONSUME',
          nameSnapshot: 'Bujia',
          referenceSnapshot: 'SKU-2',
        }),
      }),
    );
  });

  it('derives material discount amount and subtotal from percentage', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'part-1' });
    const tx = {
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
      workOrderService: {
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
      workOrderPart: {
        count: jest.fn().mockResolvedValue(0),
        create,
      },
    };
    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await service.create('tenant-1', 'wo-1', {
      quantity: '2',
      nameSnapshot: 'Filtro',
      unitPriceSnapshot: '50',
      saleUnitPriceSnapshot: '50',
      saleDiscountPercent: '10',
    });

    const data = create.mock.calls[0][0].data;
    expect(data.saleDiscountPercent.toString()).toBe('10');
    expect(data.saleDiscountAmount.toString()).toBe('10');
    expect(data.discountAmount.toString()).toBe('10');
    expect(data.subtotalSnapshot.toString()).toBe('90');
  });
});
