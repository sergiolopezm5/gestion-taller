import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  type Provider,
} from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import { WorkOrdersService } from './work-orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentSequenceService } from '../procurement/document-sequence.service';

describe('WorkOrdersService', () => {
  let service: WorkOrdersService;
  const sequence = {
    next: jest.fn(),
  };
  const prisma = {
    $transaction: jest.fn(),
    customer: {
      findFirst: jest.fn(),
    },
    vehicle: {
      findFirst: jest.fn(),
    },
    workOrder: {
      create: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    workOrderConsent: {
      upsert: jest.fn(),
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
    prisma.$transaction.mockReset();
    prisma.vehicle.findFirst.mockReset();
    prisma.workOrder.create.mockReset();
    prisma.workOrder.findFirst.mockReset();
    prisma.workOrder.updateMany.mockReset();
    prisma.workOrderConsent.upsert.mockReset();
    prisma.purchaseOrder.findMany.mockReset();
    prisma.purchaseRequest.findMany.mockReset();
    sequence.next.mockReset();
    prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => Promise<unknown>) =>
      callback(prisma),
    );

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
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      consentGiven: true,
      consent: null,
    });

    const result = await service.create('tenant-1', {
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
        consentGiven: false,
      }),
    });
    expect(prisma.workOrderConsent.upsert).not.toHaveBeenCalled();
    expect(result).toMatchObject({ id: 'wo-1', consentGiven: false });
  });

  it('infers the customer from the selected vehicle when creating a work order', async () => {
    prisma.vehicle.findFirst.mockResolvedValue({
      id: 'veh-1',
      customerId: 'cust-1',
    });
    sequence.next.mockResolvedValue('OT-2026-000002');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-2' });
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-2',
      consentGiven: false,
      consent: null,
    });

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

  it('stores a consent signature when creating a work order with a valid signature', async () => {
    sequence.next.mockResolvedValue('OT-2026-000003');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-3' });
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-3',
      consentGiven: true,
      consent: { id: 'consent-1' },
    });
    prisma.workOrderConsent.upsert.mockResolvedValue({ id: 'consent-1' });
    prisma.workOrder.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.create(
      'tenant-1',
      {
        consentSignature: {
          signatureImageDataUrl: 'data:image/png;base64,aGVsbG8=',
          signerName: '  Cliente  ',
        },
      },
      'user-1',
    );

    expect(prisma.workOrderConsent.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          tenantId: 'tenant-1',
          workOrderId: 'wo-3',
          signatureMimeType: 'image/png',
          signerName: 'Cliente',
          capturedByUserId: 'user-1',
        }),
      }),
    );
    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 'tenant-1', id: 'wo-3' }),
      data: { consentGiven: true },
    });
    expect(result).toMatchObject({ id: 'wo-3', consentGiven: true });
  });

  it('rejects invalid consent signatures', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({ id: 'wo-1' });

    await expect(
      service.captureConsent('tenant-1', 'wo-1', {
        signatureImageDataUrl: 'data:image/jpeg;base64,aGVsbG8=',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('invoices a work order: allocates an invoice number and sets invoicedAt', async () => {
    prisma.workOrder.findFirst
      .mockResolvedValueOnce({ id: 'wo-1', invoicedAt: null })
      .mockResolvedValueOnce({
        id: 'wo-1',
        invoiceNumber: 'FA-2026-000001',
        invoicedAt: new Date('2026-06-26T10:00:00.000Z'),
        consent: null,
      });
    sequence.next.mockResolvedValue('FA-2026-000001');
    prisma.workOrder.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.invoice('tenant-1', 'wo-1', 'user-1');

    expect(sequence.next).toHaveBeenCalledWith(
      prisma,
      'tenant-1',
      DocumentType.INVOICE,
    );
    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 'tenant-1', id: 'wo-1' }),
      data: expect.objectContaining({
        invoiceNumber: 'FA-2026-000001',
        invoicedByUserId: 'user-1',
        invoicedAt: expect.any(Date),
      }),
    });
    expect(result).toMatchObject({
      id: 'wo-1',
      invoiceNumber: 'FA-2026-000001',
    });
  });

  it('rejects invoicing a work order that is already invoiced', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      invoicedAt: new Date('2026-06-20T10:00:00.000Z'),
    });

    await expect(
      service.invoice('tenant-1', 'wo-1', 'user-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(sequence.next).not.toHaveBeenCalled();
    expect(prisma.workOrder.updateMany).not.toHaveBeenCalled();
  });

  it('blocks editing a work order once it is invoiced', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      customerId: null,
      vehicleId: null,
      invoicedAt: new Date('2026-06-20T10:00:00.000Z'),
    });

    await expect(
      service.update('tenant-1', 'wo-1', { notes: 'nuevo' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.workOrder.updateMany).not.toHaveBeenCalled();
  });
});
