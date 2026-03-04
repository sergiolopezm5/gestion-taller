import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { MaterialsService } from './materials.service';

describe('MaterialsService', () => {
  let service: MaterialsService;

  const prismaMock = {
    $transaction: jest.fn(),
    material: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
      findFirst: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MaterialsService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    service = module.get<MaterialsService>(MaterialsService);
  });

  it('creates material and inventory item in the same transaction', async () => {
    const material = { id: 'mat-1', sku: 'M-001' };
    const tx = {
      material: { create: jest.fn().mockResolvedValue(material) },
      inventoryItem: { create: jest.fn().mockResolvedValue({ id: 'inv-1' }) },
    };
    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    const result = await service.create('tenant-1', {
      sku: 'm-001',
      name: 'Filtro aceite',
      brand: 'Bosch',
      unit: 'unidad',
    });

    expect(tx.material.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        sku: 'M-001',
        name: 'Filtro aceite',
        brand: 'Bosch',
        unit: 'unidad',
      }),
    });
    expect(tx.inventoryItem.create).toHaveBeenCalledWith({
      data: {
        tenantId: 'tenant-1',
        materialId: 'mat-1',
        onHand: 0,
        reserved: 0,
      },
    });
    expect(result).toBe(material);
  });

  it('throws not found when updating unknown material', async () => {
    const tx = {
      material: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    prismaMock.$transaction.mockImplementation((cb: any) => cb(tx));

    await expect(service.update('tenant-1', 'missing', { name: 'x' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
