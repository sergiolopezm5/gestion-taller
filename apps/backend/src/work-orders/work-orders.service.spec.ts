import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  type Provider,
} from '@nestjs/common';
import { DocumentType, Prisma, WorkOrderStatus } from '@prisma/client';
import { ShelvesService } from '../shelves/shelves.service';
import { WorkOrdersService } from './work-orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentSequenceService } from '../procurement/document-sequence.service';
import { WorkOrderTimeMetricsService } from './work-order-time-metrics.service';
import { WorkOrderStatusService } from './work-order-status.service';
import { WORK_ORDER_STATUS_ORDER } from './lib/work-order-status';

describe('WorkOrdersService', () => {
  let service: WorkOrdersService;
  const sequence = {
    next: jest.fn(),
  };
  const shelves = {
    assignFirstFree: jest.fn(),
  };
  const timeMetrics = {
    recalculateForWorkOrder: jest.fn(),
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
      deleteMany: jest.fn(),
    },
    workOrderColumn: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      createMany: jest.fn(),
    },
    workOrderStatusHistory: {
      create: jest.fn(),
    },
    workOrderStagingAssignment: {
      updateMany: jest.fn(),
    },
    workOrderConsent: {
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    purchaseOrder: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    purchaseRequest: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    purchaseRequestLine: { count: jest.fn() },
    purchaseOrderLine: { count: jest.fn() },
    goodsReceipt: { count: jest.fn() },
    goodsReceiptLine: { count: jest.fn() },
    supplierInvoice: { count: jest.fn() },
    supplierInvoiceLine: { count: jest.fn() },
    supplierReturn: { count: jest.fn() },
    supplierReturnLine: { count: jest.fn() },
    workOrderPart: { findMany: jest.fn(), deleteMany: jest.fn() },
    inventoryItem: { findFirst: jest.fn(), update: jest.fn() },
    inventoryMovement: { create: jest.fn() },
    appointment: { updateMany: jest.fn() },
    timeEntry: { deleteMany: jest.fn(), updateMany: jest.fn() },
    workSlot: { updateMany: jest.fn() },
    tenantSettings: { findUnique: jest.fn() },
    workOrderInspection: { deleteMany: jest.fn() },
    workOrderServiceLabor: { deleteMany: jest.fn() },
    workOrderService: { createMany: jest.fn(), deleteMany: jest.fn() },
  };

  beforeEach(async () => {
    prisma.customer.findFirst.mockReset();
    prisma.$transaction.mockReset();
    prisma.vehicle.findFirst.mockReset();
    prisma.workOrder.create.mockReset();
    prisma.workOrder.findFirst.mockReset();
    prisma.workOrder.updateMany.mockReset();
    prisma.workOrder.deleteMany.mockReset();
    prisma.workOrderColumn.findFirst.mockReset();
    prisma.workOrderColumn.findMany.mockReset();
    prisma.workOrderColumn.findMany.mockResolvedValue(
      WORK_ORDER_STATUS_ORDER.map((status) => ({
        id: `column-${status}`,
        mappedStatus: status,
      })),
    );
    prisma.workOrderStatusHistory.create.mockReset();
    prisma.workOrderStagingAssignment.updateMany.mockReset();
    prisma.workOrderConsent.upsert.mockReset();
    prisma.workOrderConsent.deleteMany.mockReset();
    prisma.purchaseOrder.findMany.mockReset();
    prisma.purchaseRequest.findMany.mockReset();
    sequence.next.mockReset();
    for (const model of [
      prisma.purchaseRequest,
      prisma.purchaseRequestLine,
      prisma.purchaseOrder,
      prisma.purchaseOrderLine,
      prisma.goodsReceipt,
      prisma.goodsReceiptLine,
      prisma.supplierInvoice,
      prisma.supplierInvoiceLine,
      prisma.supplierReturn,
      prisma.supplierReturnLine,
    ]) {
      model.count.mockReset();
      model.count.mockResolvedValue(0);
    }
    prisma.workOrderPart.findMany.mockReset();
    prisma.workOrderPart.findMany.mockResolvedValue([]);
    prisma.workOrderPart.deleteMany.mockReset();
    prisma.inventoryItem.findFirst.mockReset();
    prisma.inventoryItem.update.mockReset();
    prisma.inventoryMovement.create.mockReset();
    prisma.appointment.updateMany.mockReset();
    prisma.timeEntry.deleteMany.mockReset();
    prisma.timeEntry.updateMany.mockReset();
    prisma.workSlot.updateMany.mockReset();
    prisma.workSlot.updateMany.mockResolvedValue({ count: 0 });
    prisma.tenantSettings.findUnique.mockReset();
    prisma.tenantSettings.findUnique.mockResolvedValue({
      timeZone: 'Europe/Madrid',
    });
    timeMetrics.recalculateForWorkOrder.mockReset();
    prisma.workOrderInspection.deleteMany.mockReset();
    prisma.workOrderServiceLabor.deleteMany.mockReset();
    prisma.workOrderService.deleteMany.mockReset();
    prisma.workOrderService.createMany.mockReset();
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
    shelves.assignFirstFree.mockReset();
    shelves.assignFirstFree.mockResolvedValue(null);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkOrdersService,
        WorkOrderStatusService,
        { provide: PrismaService, useValue: prisma } as Provider,
        { provide: DocumentSequenceService, useValue: sequence } as Provider,
        { provide: ShelvesService, useValue: shelves } as Provider,
        {
          provide: WorkOrderTimeMetricsService,
          useValue: timeMetrics,
        } as Provider,
      ],
    }).compile();

    service = module.get<WorkOrdersService>(WorkOrdersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('throws NotFoundException when work order does not exist', async () => {
    prisma.workOrder.findFirst.mockResolvedValue(null);

    await expect(
      service.getProcurementSummary('tenant-1', 'wo-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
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
      title: '  Cambio de embrague  ',
      notes: '  Recepcion rapida  ',
      consentGiven: true,
      services: [],
    });

    expect(prisma.customer.findFirst).not.toHaveBeenCalled();
    expect(prisma.vehicle.findFirst).not.toHaveBeenCalled();
    expect(prisma.workOrder.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        internalNumber: 'OT-2026-000001',
        title: 'Cambio de embrague',
        customerId: null,
        vehicleId: null,
        notes: 'Recepcion rapida',
        estimatedMinutes: 0,
        consentGiven: false,
      }),
    });
    expect(shelves.assignFirstFree).toHaveBeenCalledWith('tenant-1', 'wo-1');
    expect(prisma.workOrderConsent.upsert).not.toHaveBeenCalled();
    expect(prisma.workOrderService.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          tenantId: 'tenant-1',
          workOrderId: 'wo-1',
          // Servicio principal sin nombre (T-0054).
          name: '',
          isDefault: true,
          status: 'DRAFT',
          position: 0,
          estimatedMinutes: 0,
        }),
      ],
    });
    expect(result).toMatchObject({ id: 'wo-1', consentGiven: false });
  });

  it('links the internal template of each service by position without touching the DTO', async () => {
    sequence.next.mockResolvedValue('OT-2026-000011');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-11' });
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-11',
      estimatedMinutes: 90,
      consentGiven: false,
      consent: null,
    });

    await service.create(
      'tenant-1',
      {
        services: [
          { name: 'Revisión', estimatedMinutes: 60 },
          { name: 'Frenos', estimatedMinutes: 30 },
        ],
      },
      undefined,
      { serviceTemplateIds: [null, 'tpl-1'] },
    );

    const { data } = prisma.workOrderService.createMany.mock.calls[0][0];
    expect(data[0].serviceTemplateId).toBeUndefined();
    expect(data[1]).toMatchObject({
      name: 'Frenos',
      serviceTemplateId: 'tpl-1',
    });
  });

  it('with several services only the first one (position 0) is the main service (T-0054)', async () => {
    sequence.next.mockResolvedValue('OT-2026-000012');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-12' });
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-12',
      estimatedMinutes: 90,
      consentGiven: false,
      consent: null,
    });

    await service.create('tenant-1', {
      services: [
        { name: 'Revisión', estimatedMinutes: 60 },
        { name: 'Frenos', estimatedMinutes: 30 },
        { name: 'Aceite', estimatedMinutes: 30 },
      ],
    });

    const { data } = prisma.workOrderService.createMany.mock.calls[0][0];
    expect(data.map((s: any) => [s.name, s.isDefault])).toEqual([
      ['Revisión', true],
      ['Frenos', false],
      ['Aceite', false],
    ]);
  });

  it('creates the requested services in order and stores their total estimated minutes', async () => {
    sequence.next.mockResolvedValue('OT-2026-000010');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-10' });
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-10',
      estimatedMinutes: 150,
      consentGiven: false,
      consent: null,
    });

    await service.create('tenant-1', {
      services: [
        {
          name: '  Revisión  ',
          description: '  General  ',
          estimatedMinutes: 60,
        },
        { name: 'Frenos', description: ' ', estimatedMinutes: 90 },
      ],
    });

    expect(prisma.workOrder.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        estimatedMinutes: 150,
      }),
    });
    expect(prisma.workOrderService.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          tenantId: 'tenant-1',
          workOrderId: 'wo-10',
          name: 'Revisión',
          description: 'General',
          position: 0,
          estimatedMinutes: 60,
        }),
        expect.objectContaining({
          tenantId: 'tenant-1',
          workOrderId: 'wo-10',
          name: 'Frenos',
          description: null,
          position: 1,
          estimatedMinutes: 90,
        }),
      ],
    });
  });

  it('rejects an invalid requested service before creating the work order', async () => {
    await expect(
      service.create('tenant-1', {
        services: [{ name: '  ', estimatedMinutes: 0 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.workOrder.create).not.toHaveBeenCalled();
    expect(prisma.workOrderService.createMany).not.toHaveBeenCalled();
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

  it('normalizes and stores temporary customer and vehicle data', async () => {
    sequence.next.mockResolvedValue('RO26-000004');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-4' });
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-4',
      consentGiven: false,
      consent: null,
    });

    await service.create('tenant-1', {
      customerContactName: '  Cliente ocasional  ',
      customerContactPhone: ' 600123123 ',
      vehiclePlateText: ' 1234 abc ',
    });

    expect(prisma.workOrder.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        customerId: null,
        vehicleId: null,
        customerContactName: 'Cliente ocasional',
        customerContactPhone: '600123123',
        vehiclePlateText: '1234 ABC',
      }),
    });
  });

  it('normalizes brand and model of the temporary vehicle without uppercasing and nulls them with a vehicle', async () => {
    sequence.next.mockResolvedValue('RO26-000005');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-5' });
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-5',
      consentGiven: false,
      consent: null,
    });

    await service.create('tenant-1', {
      vehiclePlateText: '1234 abc',
      vehicleBrandText: '  Seat ',
      vehicleModelText: '   ',
    });
    expect(prisma.workOrder.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        vehiclePlateText: '1234 ABC',
        vehicleBrandText: 'Seat',
        vehicleModelText: null,
      }),
    });

    prisma.vehicle.findFirst.mockResolvedValue({
      id: 'veh-1',
      customerId: 'c-1',
    });
    await service.create('tenant-1', {
      vehicleId: 'veh-1',
      vehicleBrandText: ' ',
    });
    expect(prisma.workOrder.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        vehicleBrandText: null,
        vehicleModelText: null,
      }),
    });
  });

  it('rejects brand or model together with a registered vehicle on create', async () => {
    await expect(
      service.create('tenant-1', {
        vehicleId: 'veh-1',
        vehicleModelText: 'Ibiza',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.workOrder.create).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ vehicleId: 'veh-1' }),
      }),
    );
  });

  it('fails the work-order transaction when the default service cannot be created', async () => {
    sequence.next.mockResolvedValue('RO26-000005');
    prisma.workOrder.create.mockResolvedValue({ id: 'wo-5' });
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-5',
      consentGiven: false,
      consent: null,
    });
    prisma.workOrderService.createMany.mockRejectedValue(
      new Error('service create failed'),
    );

    await expect(service.create('tenant-1', {})).rejects.toThrow(
      'service create failed',
    );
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

  it('invoice closes open time entries, recalculates metrics and releases the shelf in the same transaction', async () => {
    prisma.workOrder.findFirst
      .mockResolvedValueOnce({ id: 'wo-1', invoicedAt: null })
      .mockResolvedValueOnce({
        id: 'wo-1',
        invoiceNumber: 'FA-2026-000001',
        consent: null,
      });
    sequence.next.mockResolvedValue('FA-2026-000001');
    prisma.workOrder.updateMany.mockResolvedValue({ count: 1 });
    prisma.timeEntry.updateMany.mockResolvedValue({ count: 2 });
    prisma.workOrderStagingAssignment.updateMany.mockResolvedValue({
      count: 1,
    });

    await service.invoice('tenant-1', 'wo-1', 'user-1');

    expect(prisma.timeEntry.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1', workOrderId: 'wo-1', finishedAt: null },
      data: { finishedAt: expect.any(Date) },
    });
    const now = prisma.timeEntry.updateMany.mock.calls[0][0].data.finishedAt;
    expect(timeMetrics.recalculateForWorkOrder).toHaveBeenCalledWith(
      'tenant-1',
      'wo-1',
      prisma,
      now,
    );
    expect(prisma.workOrderStagingAssignment.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1', workOrderId: 'wo-1', releasedAt: null },
      data: { releasedAt: now },
    });
    expect(prisma.workOrder.updateMany.mock.calls[0][0].data.invoicedAt).toBe(
      now,
    );
  });

  it('invoice closes the work order slots (in progress done, pending cancelled) scoped to the tenant', async () => {
    prisma.workOrder.findFirst
      .mockResolvedValueOnce({ id: 'wo-1', invoicedAt: null })
      .mockResolvedValueOnce({
        id: 'wo-1',
        invoiceNumber: 'FA-2026-000001',
        consent: null,
      });
    sequence.next.mockResolvedValue('FA-2026-000001');
    prisma.workOrder.updateMany.mockResolvedValue({ count: 1 });

    await service.invoice('tenant-1', 'wo-1', 'user-1');

    const calls = prisma.workSlot.updateMany.mock.calls.map((call) => call[0]);
    expect(calls).toHaveLength(3);
    for (const call of calls) {
      expect(call.where).toMatchObject({
        tenantId: 'tenant-1',
        workOrderId: 'wo-1',
      });
    }
    expect(calls[0]).toMatchObject({
      where: { status: 'IN_PROGRESS' },
      data: { status: 'DONE' },
    });
    expect(calls[1].data).toEqual({ status: 'CANCELLED' });
  });

  it('invoice is atomic: a concurrent invoice that already won makes the second one fail and roll back', async () => {
    prisma.workOrder.findFirst.mockResolvedValueOnce({
      id: 'wo-1',
      invoicedAt: null,
    });
    sequence.next.mockResolvedValue('FA-2026-000002');
    // La otra petición facturó entre la lectura y la escritura.
    prisma.workOrder.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.invoice('tenant-1', 'wo-1', 'user-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          id: 'wo-1',
          invoicedAt: null,
        }),
      }),
    );
  });

  it('invoice does not close anything when the work order is already invoiced', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      invoicedAt: new Date('2026-06-20T10:00:00.000Z'),
    });

    await expect(
      service.invoice('tenant-1', 'wo-1', 'user-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.timeEntry.updateMany).not.toHaveBeenCalled();
    expect(timeMetrics.recalculateForWorkOrder).not.toHaveBeenCalled();
    expect(prisma.workOrderStagingAssignment.updateMany).not.toHaveBeenCalled();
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

  it('prevents replacing a definitive customer', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      customerId: 'cust-1',
      vehicleId: null,
      invoicedAt: null,
    });

    await expect(
      service.update('tenant-1', 'wo-1', { customerId: 'cust-2' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.workOrder.updateMany).not.toHaveBeenCalled();
  });

  it('sets the selected vehicle and its owner atomically and clears temporary data', async () => {
    prisma.workOrder.findFirst
      .mockResolvedValueOnce({
        id: 'wo-1',
        customerId: null,
        vehicleId: null,
        customerContactName: 'Temporal',
        customerContactPhone: '600000000',
        vehiclePlateText: 'TEMP',
        invoicedAt: null,
      })
      .mockResolvedValueOnce({
        id: 'wo-1',
        consentGiven: false,
        consent: null,
      });
    prisma.vehicle.findFirst.mockResolvedValue({
      id: 'veh-1',
      customerId: 'cust-1',
    });
    prisma.workOrder.updateMany.mockResolvedValue({ count: 1 });

    await service.update('tenant-1', 'wo-1', { vehicleId: 'veh-1' });

    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 'tenant-1', id: 'wo-1' }),
      data: expect.objectContaining({
        vehicleId: 'veh-1',
        customerId: 'cust-1',
        customerContactName: null,
        customerContactPhone: null,
        vehiclePlateText: null,
      }),
    });
  });

  it('clears brand and model when a registered vehicle is assigned', async () => {
    prisma.workOrder.findFirst
      .mockResolvedValueOnce({
        id: 'wo-1',
        customerId: null,
        vehicleId: null,
        vehiclePlateText: 'TEMP',
        vehicleBrandText: 'Seat',
        vehicleModelText: 'Ibiza',
        invoicedAt: null,
      })
      .mockResolvedValueOnce({
        id: 'wo-1',
        consentGiven: false,
        consent: null,
      });
    prisma.vehicle.findFirst.mockResolvedValue({
      id: 'veh-1',
      customerId: 'cust-1',
    });
    prisma.workOrder.updateMany.mockResolvedValue({ count: 1 });

    await service.update('tenant-1', 'wo-1', { vehicleId: 'veh-1' });

    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 'tenant-1', id: 'wo-1' }),
      data: expect.objectContaining({
        vehiclePlateText: null,
        vehicleBrandText: null,
        vehicleModelText: null,
      }),
    });
  });

  it('updates brand and model of a temporary vehicle (empty clears)', async () => {
    prisma.workOrder.findFirst
      .mockResolvedValueOnce({
        id: 'wo-1',
        customerId: null,
        vehicleId: null,
        invoicedAt: null,
      })
      .mockResolvedValueOnce({
        id: 'wo-1',
        consentGiven: false,
        consent: null,
      });
    prisma.workOrder.updateMany.mockResolvedValue({ count: 1 });

    await service.update('tenant-1', 'wo-1', {
      vehicleBrandText: ' Seat ',
      vehicleModelText: '',
    });

    expect(prisma.workOrder.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 'tenant-1', id: 'wo-1' }),
      data: expect.objectContaining({
        vehicleBrandText: 'Seat',
        vehicleModelText: null,
      }),
    });
  });

  it('rejects brand/model together with vehicleId (400) and on a definitive vehicle (409)', async () => {
    prisma.workOrder.findFirst.mockResolvedValueOnce({
      id: 'wo-1',
      customerId: null,
      vehicleId: null,
      invoicedAt: null,
    });
    await expect(
      service.update('tenant-1', 'wo-1', {
        vehicleId: 'veh-1',
        vehicleBrandText: 'Seat',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.workOrder.findFirst.mockResolvedValueOnce({
      id: 'wo-1',
      customerId: 'cust-1',
      vehicleId: 'veh-1',
      invoicedAt: null,
    });
    await expect(
      service.update('tenant-1', 'wo-1', { vehicleModelText: 'Ibiza' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.workOrder.updateMany).not.toHaveBeenCalled();
  });

  it('blocks deleting a work order with procurement links', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      internalNumber: 'RO26-000001',
      invoicedAt: null,
    });
    prisma.purchaseOrderLine.count.mockResolvedValue(1);

    await expect(service.remove('tenant-1', 'wo-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.workOrder.deleteMany).not.toHaveBeenCalled();
  });

  it('deletes an operational work order tenant-safely without touching its sequence', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      internalNumber: 'RO26-000001',
      invoicedAt: null,
    });
    prisma.workOrder.deleteMany.mockResolvedValue({ count: 1 });

    await expect(service.remove('tenant-1', 'wo-1')).resolves.toEqual({
      success: true,
    });

    expect(prisma.appointment.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        tenantId: 'tenant-1',
        workOrderId: 'wo-1',
      }),
      data: { workOrderId: null },
    });
    expect(prisma.workOrder.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ tenantId: 'tenant-1', id: 'wo-1' }),
    });
    expect(sequence.next).not.toHaveBeenCalled();
  });

  it('restores consumed stock before deleting a work order', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      internalNumber: 'RO26-000001',
      invoicedAt: null,
    });
    prisma.workOrderPart.findMany.mockResolvedValue([
      {
        id: 'part-1',
        inventoryItemId: 'item-1',
        quantity: new Prisma.Decimal(2),
      },
    ]);
    prisma.inventoryItem.findFirst.mockResolvedValue({
      id: 'item-1',
      materialId: 'material-1',
    });
    prisma.workOrder.deleteMany.mockResolvedValue({ count: 1 });

    await service.remove('tenant-1', 'wo-1');

    expect(prisma.inventoryItem.update).toHaveBeenCalledWith({
      where: { id: 'item-1' },
      data: { onHand: { increment: new Prisma.Decimal(2) } },
    });
    expect(prisma.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        inventoryItemId: 'item-1',
        materialId: 'material-1',
        reason: 'WORKORDER_REVERT',
        deltaOnHand: new Prisma.Decimal(2),
      }),
    });
  });

  it('releases the active staging assignment when completing a work order', async () => {
    prisma.workOrder.findFirst.mockResolvedValue({
      id: 'wo-1',
      status: WorkOrderStatus.IN_PROGRESS,
      invoicedAt: null,
      checkedInAt: new Date(),
      checkedOutAt: null,
      consent: null,
    });
    prisma.workOrderColumn.findFirst.mockResolvedValue({ id: 'column-done' });
    prisma.workOrder.updateMany.mockResolvedValue({ count: 1 });
    prisma.workOrderStagingAssignment.updateMany.mockResolvedValue({
      count: 1,
    });

    await service.updateStatus('tenant-1', 'wo-1', WorkOrderStatus.DONE);

    expect(prisma.workOrderStagingAssignment.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        tenantId: 'tenant-1',
        workOrderId: 'wo-1',
        releasedAt: null,
      }),
      data: { releasedAt: expect.any(Date) },
    });
  });
});
