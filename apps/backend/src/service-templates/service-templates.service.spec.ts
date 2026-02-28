import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { ServiceTemplatesService } from './service-templates.service';

describe('ServiceTemplatesService', () => {
  let service: ServiceTemplatesService;

  const prismaMock = {
    serviceTemplate: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    serviceTemplatePart: {
      create: jest.fn(),
    },
    inventoryItem: {
      findFirst: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServiceTemplatesService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    service = module.get<ServiceTemplatesService>(ServiceTemplatesService);
  });

  it('lists active templates by default', async () => {
    prismaMock.serviceTemplate.findMany.mockResolvedValue([]);

    await service.list('tenant-1');

    expect(prismaMock.serviceTemplate.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1', isArchived: false },
      orderBy: [{ createdAt: 'desc' }],
    });
  });

  it('rejects placeholder parts that also send inventoryItemId', async () => {
    prismaMock.serviceTemplate.findFirst.mockResolvedValue({ id: 'tpl-1' });

    await expect(
      service.createPart('tenant-1', 'tpl-1', {
        isPlaceholder: true,
        inventoryItemId: 'inv-1',
        placeholderLabel: 'Filtro',
        nameSnapshot: 'Filtro',
        quantity: '1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prismaMock.serviceTemplatePart.create).not.toHaveBeenCalled();
  });
});
