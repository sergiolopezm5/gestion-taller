import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, type Provider } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { WorkOrdersService } from './work-orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentSequenceService } from '../procurement/document-sequence.service';

describe('WorkOrdersService', () => {
  let service: WorkOrdersService;
  const sequence = {
    next: jest.fn(),
  };
  const prisma = {
    customer: {
      findFirst: jest.fn(),
    },
    vehicle: {
      findFirst: jest.fn(),
    },
    workOrder: {
      create: jest.fn(),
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
    prisma.customer.findFirst.mockReset();
    prisma.vehicle.findFirst.mockReset();
    prisma.workOrder.create.mockReset();
    prisma.workOrder.findFirst.mockReset();
    prisma.purchaseOrder.findMany.mockReset();
    prisma.purchaseRequest.findMany.mockReset();
    sequence.next.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkOrdersService,
        { provide: PrismaService, useValue: prisma } as Provider,
        { provide: DocumentSequenceService, useValue: sequence } as Provider,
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

  it('creates a partial work order without customer and vehicle', async () => {
    sequence.next.mockResolvedValue('OT-2026-000001');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-1' });

    await service.create('tenant-1', {
      notes: '  Recepcion rapida  ',
      consentGiven: true,
    });

    expect(prisma.customer.findFirst).not.toHaveBeenCalled();
    expect(prisma.vehicle.findFirst).not.toHaveBeenCalled();
    expect(prisma.workOrder.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        internalNumber: 'OT-2026-000001',
        customerId: null,
        vehicleId: null,
        notes: 'Recepcion rapida',
        consentGiven: true,
      }),
    });
  });

  it('infers the customer from the selected vehicle when creating a work order', async () => {
    prisma.vehicle.findFirst.mockResolvedValue({
      id: 'veh-1',
      customerId: 'cust-1',
    });
    sequence.next.mockResolvedValue('OT-2026-000002');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-2' });

    await service.create('tenant-1', {
      vehicleId: 'veh-1',
    });

    expect(prisma.customer.findFirst).not.toHaveBeenCalled();
    expect(prisma.workOrder.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        internalNumber: 'OT-2026-000002',
        customerId: 'cust-1',
        vehicleId: 'veh-1',
      }),
    });
  });
});
