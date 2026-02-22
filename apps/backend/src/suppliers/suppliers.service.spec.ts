import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { SuppliersService } from './suppliers.service';

describe('SuppliersService', () => {
  let service: SuppliersService;
  const prismaMock = {
    supplier: {
      findMany: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      findFirst: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SuppliersService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    service = module.get<SuppliersService>(SuppliersService);
  });

  it('lists active suppliers by default', async () => {
    prismaMock.supplier.findMany.mockResolvedValue([]);

    await service.list('tenant-1');

    expect(prismaMock.supplier.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1', isActive: true },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('soft deletes a supplier', async () => {
    prismaMock.supplier.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.softDelete('tenant-1', 'sup-1');

    expect(prismaMock.supplier.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1', id: 'sup-1' },
      data: { isActive: false },
    });
    expect(result).toEqual({ success: true });
  });

  it('throws not found when soft deleting an unknown supplier', async () => {
    prismaMock.supplier.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.softDelete('tenant-1', 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
