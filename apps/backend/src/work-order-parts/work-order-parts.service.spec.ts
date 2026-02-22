import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WorkOrderPartsService } from './work-order-parts.service';

describe('WorkOrderPartsService', () => {
  let service: WorkOrderPartsService;

  const prismaMock = {
    workOrder: { findFirst: jest.fn() },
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

  it('accumulates requested quantity when material already exists in the same work order', async () => {
    const tx = {
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({ allowNegativeStock: false }),
      },
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
      material: { findFirst: jest.fn().mockResolvedValue({ id: 'mat-1' }) },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 8,
          reserved: 0,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 6,
          reserved: 0,
        }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mov-1' }),
      },
      workOrderPart: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'part-1',
          qtyRequested: 3,
          qtyReserved: 0,
          qtyUsed: 3,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'part-1',
          qtyRequested: 5,
          qtyReserved: 0,
          qtyUsed: 5,
          status: 'USED',
        }),
      },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await service.create('tenant-1', 'wo-1', { materialId: 'mat-1', qtyRequested: 2 });

    expect(tx.workOrderPart.update).toHaveBeenCalledWith({
      where: { id: 'part-1' },
      data: {
        qtyRequested: 5,
        qtyUsed: 5,
        status: 'USED',
      },
      include: {
        material: {
          select: {
            id: true,
            sku: true,
            name: true,
            brand: true,
            unit: true,
          },
        },
      },
    });

    expect(tx.inventoryItem.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { onHand: 6 },
    });
  });

  it('removes part and restocks inventory', async () => {
    const tx = {
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
      workOrderPart: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'part-1',
          materialId: 'mat-1',
          qtyRequested: 3,
          qtyReserved: 0,
          qtyUsed: 3,
          status: 'USED',
        }),
        delete: jest.fn().mockResolvedValue({ id: 'part-1' }),
      },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 7,
          reserved: 0,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 10,
          reserved: 0,
        }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mov-1' }),
      },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await service.remove('tenant-1', 'wo-1', 'part-1');

    expect(tx.inventoryItem.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: {
        onHand: 10,
        reserved: 0,
      },
    });
    expect(tx.workOrderPart.delete).toHaveBeenCalledWith({
      where: { id: 'part-1' },
    });
  });

  it('fails reservation when stock is not available and negative stock is disabled', async () => {
    const tx = {
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({ allowNegativeStock: false }),
      },
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
      workOrderPart: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'part-1',
          materialId: 'mat-1',
          qtyRequested: 5,
          qtyReserved: 0,
          qtyUsed: 0,
          status: 'REQUESTED',
        }),
      },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 2,
          reserved: 1,
        }),
      },
      inventoryMovement: { create: jest.fn() },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await expect(service.reserve('tenant-1', 'wo-1', 'part-1', 2)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('consumes reserved quantity and updates stock and used', async () => {
    const tx = {
      tenantSettings: {
        findUnique: jest.fn().mockResolvedValue({ allowNegativeStock: false }),
      },
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
      workOrderPart: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'part-1',
          materialId: 'mat-1',
          qtyRequested: 10,
          qtyReserved: 4,
          qtyUsed: 1,
          status: 'RESERVED',
        }),
        update: jest.fn().mockResolvedValue({
          id: 'part-1',
          qtyReserved: 2,
          qtyUsed: 3,
          status: 'RESERVED',
        }),
      },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 8,
          reserved: 4,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 6,
          reserved: 2,
        }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mov-1' }),
      },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await service.consume('tenant-1', 'wo-1', 'part-1', 2);

    expect(tx.inventoryItem.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: {
        reserved: 2,
        onHand: 6,
      },
    });

    expect(tx.workOrderPart.update).toHaveBeenCalledWith({
      where: { id: 'part-1' },
      data: {
        qtyReserved: 2,
        qtyUsed: 3,
        status: 'RESERVED',
      },
      include: {
        material: {
          select: {
            id: true,
            sku: true,
            name: true,
            brand: true,
            unit: true,
          },
        },
      },
    });

    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: {
        tenantId: 'tenant-1',
        materialId: 'mat-1',
        inventoryItemId: 'inv-1',
        reason: 'WORKORDER_CONSUME',
        deltaOnHand: -2,
        deltaReserved: -2,
        note: 'WO wo-1 part part-1',
      },
    });
  });

  it('releases reserved quantity and updates part and inventory reserved stock', async () => {
    const tx = {
      workOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'wo-1' }) },
      workOrderPart: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'part-1',
          materialId: 'mat-1',
          qtyRequested: 5,
          qtyReserved: 3,
          qtyUsed: 1,
          status: 'RESERVED',
        }),
        update: jest.fn().mockResolvedValue({
          id: 'part-1',
          qtyReserved: 1,
          qtyUsed: 1,
          status: 'RESERVED',
        }),
      },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 10,
          reserved: 3,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 10,
          reserved: 1,
        }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mov-1' }),
      },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await service.release('tenant-1', 'wo-1', 'part-1', 2);

    expect(tx.inventoryItem.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: {
        reserved: 1,
      },
    });

    expect(tx.workOrderPart.update).toHaveBeenCalledWith({
      where: { id: 'part-1' },
      data: {
        qtyReserved: 1,
        status: 'RESERVED',
      },
      include: {
        material: {
          select: {
            id: true,
            sku: true,
            name: true,
            brand: true,
            unit: true,
          },
        },
      },
    });
  });
});
