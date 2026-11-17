import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentSequenceService } from '../procurement/document-sequence.service';
import { PurchaseOrdersService } from '../purchase-orders/purchase-orders.service';
import { PurchaseRequestsService } from '../purchase-requests/purchase-requests.service';
import { GoodsReceiptsService } from './goods-receipts.service';
import { WorkOrderStatusService } from '../work-orders/work-order-status.service';

describe('GoodsReceiptsService', () => {
  let service: GoodsReceiptsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GoodsReceiptsService,
        { provide: PrismaService, useValue: {} },
        { provide: DocumentSequenceService, useValue: {} },
        { provide: PurchaseOrdersService, useValue: { syncStatus: jest.fn() } },
        {
          provide: PurchaseRequestsService,
          useValue: { syncRequestStatuses: jest.fn() },
        },
        {
          provide: WorkOrderStatusService,
          useValue: { changeStatus: jest.fn() },
        },
      ],
    }).compile();

    service = module.get(GoodsReceiptsService);
  });

  it('marks the active staging kit for tenant-safe review after receiving linked parts', async () => {
    const stagingUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      goodsReceipt: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'receipt-1',
          tenantId: 'tenant-1',
          supplierId: null,
          purchaseOrderId: null,
          workOrderId: 'wo-1',
          internalNumber: 'GR-1',
          lines: [
            {
              id: 'line-1',
              materialId: 'material-1',
              inventoryMovementId: null,
              purchaseOrderLineId: null,
              purchaseRequestLineId: null,
              workOrderId: 'wo-1',
              quantity: new Prisma.Decimal(1),
              unitCostNet: new Prisma.Decimal(10),
              supplierDiscountPercent: null,
              supplierReferenceSnapshot: null,
            },
          ],
        }),
      },
      inventoryItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'item-1',
          materialId: 'material-1',
          onHand: new Prisma.Decimal(0),
          averageCost: new Prisma.Decimal(0),
        }),
        update: jest.fn(),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'movement-1' }),
      },
      goodsReceiptLine: { update: jest.fn() },
      workOrderStagingAssignment: { updateMany: stagingUpdateMany },
      workOrder: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'wo-1',
          status: WorkOrderStatus.DONE,
        }),
      },
    } as unknown as Prisma.TransactionClient;

    await service.confirmTx(tx, 'tenant-1', 'receipt-1');

    expect(stagingUpdateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        tenantId: 'tenant-1',
        workOrderId: { in: ['wo-1'] },
        releasedAt: null,
      }),
      data: { needsReview: true },
    });
  });
});
