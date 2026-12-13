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
    $transaction: jest.fn(),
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

  describe('duplicate', () => {
    const txMock = {
      serviceTemplate: { findFirst: jest.fn(), create: jest.fn() },
      serviceTemplateLabor: { createMany: jest.fn() },
      serviceTemplatePart: { createMany: jest.fn() },
    };

    beforeEach(() => {
      prismaMock.$transaction.mockImplementation(
        (fn: (tx: unknown) => unknown) => fn(txMock),
      );
      txMock.serviceTemplate.create.mockResolvedValue({ id: 'tpl-2' });
      jest
        .spyOn(service, 'getById')
        .mockResolvedValue({ id: 'tpl-2' } as never);
    });

    const duplicateFrom = async (name: string) => {
      txMock.serviceTemplate.findFirst.mockResolvedValue({
        id: 'tpl-1',
        name,
        description: null,
        labors: [],
        parts: [],
      });
      await service.duplicate('tenant-1', 'tpl-1');
      return (
        txMock.serviceTemplate.create.mock.calls[0][0] as {
          data: { name: string };
        }
      ).data.name;
    };

    it('nombra la copia con el sufijo (copia)', async () => {
      expect(await duplicateFrom('Cambio de aceite')).toBe(
        'Cambio de aceite (copia)',
      );
    });

    it('recorta el nombre para que la copia no pase de 200 caracteres', async () => {
      const name = await duplicateFrom('a'.repeat(200));
      expect(name).toHaveLength(200);
      expect(name.endsWith(' (copia)')).toBe(true);
    });
  });
});
