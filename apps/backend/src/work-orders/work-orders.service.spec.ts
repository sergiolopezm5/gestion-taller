import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, type Provider } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { WorkOrdersService } from './work-orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentSequenceService } from '../procurement/document-sequence.service';

describe('WorkOrdersService', () => {
  let service: WorkOrdersService;
  const prisma = {
    workOrder: {
      findFirst: jest.fn(),
    },
    purchaseOrder: {
      findMany: jest.fn(),
    },
    purchaseRequest: {
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    prisma.workOrder.findFirst.mockReset();
    prisma.purchaseOrder.findMany.mockReset();
    prisma.purchaseRequest.findMany.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkOrdersService,
        { provide: PrismaService, useValue: prisma } as Provider,
        { provide: DocumentSequenceService, useValue: {} } as Provider,
      ],
    }).compile();

    service = module.get<WorkOrdersService>(WorkOrdersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('throws NotFoundException when work order does not exist', async () => {
    prisma.workOrder.findFirst.mockResolvedValue(null);

    await expect(service.getProcurementSummary('tenant-1', 'wo-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('includes purchase requests linked by request or line work order', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      internalNumber: 'RO26-000001',
    });
    prisma.purchaseOrder.findMany.mockResolvedValue([]);
    prisma.purchaseRequest.findMany.mockResolvedValue([
      {
        id: 'pr-1',
        internalNumber: 'PR-2026-000001',
        status: 'REQUESTED',
        requestedAt: new Date('2026-03-10T00:00:00.000Z'),
        createdAt: new Date('2026-03-10T00:00:00.000Z'),
        notes: null,
        workOrderId: null,
        lines: [
          {
            id: 'line-1',
            workOrderId: 'wo-1',
            materialId: null,
            estimatedReference: null,
            description: 'Filtro de aceite',
            quantity: new Prisma.Decimal(1),
            orderedQuantity: new Prisma.Decimal(0),
            receivedQuantity: new Prisma.Decimal(0),
            status: 'REQUESTED',
            purchaseOrderLinks: [],
          },
          {
            id: 'line-2',
            workOrderId: 'wo-2',
            materialId: null,
            estimatedReference: null,
            description: 'No relacionada',
            quantity: new Prisma.Decimal(1),
            orderedQuantity: new Prisma.Decimal(0),
            receivedQuantity: new Prisma.Decimal(0),
            status: 'REQUESTED',
            purchaseOrderLinks: [],
          },
        ],
      },
    ]);

    const result = await service.getProcurementSummary('tenant-1', 'wo-1');

    expect(prisma.purchaseRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: 'tenant-1' }),
      }),
    );
    expect(result.purchaseRequests).toHaveLength(1);
    expect(result.purchaseRequests[0]?.lines).toHaveLength(1);
    expect(result.purchaseRequests[0]?.lines[0]).toMatchObject({
      id: 'line-1',
      description: 'Filtro de aceite',
      status: 'PENDING',
    });
  });
});
