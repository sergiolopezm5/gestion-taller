import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from './inventory.service';

describe('InventoryService', () => {
  let service: InventoryService;

  const prismaMock = {
    tenantSettings: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
    inventoryItem: {
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    service = module.get<InventoryService>(InventoryService);
  });

  it('adjusts stock and creates movement', async () => {
    prismaMock.tenantSettings.findUnique.mockResolvedValue({
      allowNegativeStock: false,
    });

    const tx = {
      material: { findFirst: jest.fn().mockResolvedValue({ id: 'mat-1' }) },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          materialId: 'mat-1',
          onHand: 5,
          reserved: 0,
        }),
        update: jest.fn().mockResolvedValue({ id: 'inv-1', onHand: 8 }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mov-1' }),
      },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    const result = await service.adjust('tenant-1', 'mat-1', { delta: '3' });

    expect(tx.inventoryItem.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { onHand: expect.anything() },
      include: { material: true },
    });
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        materialId: 'mat-1',
        inventoryItemId: 'inv-1',
        reason: 'ADJUSTMENT',
        deltaOnHand: expect.anything(),
        deltaReserved: expect.anything(),
        note: undefined,
      }),
    });
    expect(result).toEqual(
      expect.objectContaining({
        id: 'inv-1',
        onHand: 8,
        reserved: null,
        quantity: 8,
      }),
    );
  });

  it('rejects negative onHand when allowNegativeStock is false', async () => {
    prismaMock.tenantSettings.findUnique.mockResolvedValue({
      allowNegativeStock: false,
    });

    const tx = {
      material: { findFirst: jest.fn().mockResolvedValue({ id: 'mat-1' }) },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          materialId: 'mat-1',
          onHand: 1,
          reserved: 0,
        }),
      },
      inventoryMovement: { create: jest.fn() },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await expect(
      service.adjust('tenant-1', 'mat-1', { delta: '-2' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allows negative onHand when allowNegativeStock is true', async () => {
    prismaMock.tenantSettings.findUnique.mockResolvedValue({
      allowNegativeStock: true,
    });

    const tx = {
      material: { findFirst: jest.fn().mockResolvedValue({ id: 'mat-1' }) },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          materialId: 'mat-1',
          onHand: 1,
          reserved: 0,
        }),
        update: jest.fn().mockResolvedValue({ id: 'inv-1', onHand: -1 }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mov-1' }),
      },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    const result = await service.adjust('tenant-1', 'mat-1', { delta: '-2' });

    expect(result).toEqual(
      expect.objectContaining({
        id: 'inv-1',
        onHand: -1,
        reserved: null,
        quantity: -1,
      }),
    );
  });

  it('throws not found when material does not exist', async () => {
    prismaMock.tenantSettings.findUnique.mockResolvedValue({
      allowNegativeStock: false,
    });
    const tx = {
      material: { findFirst: jest.fn().mockResolvedValue(null) },
      inventoryItem: { findFirst: jest.fn() },
      inventoryMovement: { create: jest.fn() },
    };

    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await expect(
      service.adjust('tenant-1', 'missing', { delta: '1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
