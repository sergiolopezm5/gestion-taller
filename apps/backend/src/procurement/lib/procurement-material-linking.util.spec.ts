import { Prisma } from '@prisma/client';
import {
  collectLinkedPurchaseRequestLineIds,
  propagateMaterialIdToLinkedLines,
} from './procurement-material-linking.util';

describe('procurement-material-linking.util', () => {
  it('collectLinkedPurchaseRequestLineIds should avoid duplicated request ids', () => {
    expect(
      collectLinkedPurchaseRequestLineIds('pr-line-1', 'pr-line-1'),
    ).toEqual(['pr-line-1']);
    expect(
      collectLinkedPurchaseRequestLineIds('pr-line-1', 'pr-line-2'),
    ).toEqual(['pr-line-1', 'pr-line-2']);
  });

  it('propagateMaterialIdToLinkedLines should only update nullable links', async () => {
    const tx = {
      purchaseRequestLine: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      purchaseOrderLine: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      goodsReceiptLine: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      supplierInvoiceLine: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    } as unknown as Prisma.TransactionClient;

    await propagateMaterialIdToLinkedLines(tx, 'tenant-1', 'material-1', {
      purchaseRequestLineId: 'pr-line-1',
      purchaseOrderLineId: 'po-line-1',
      goodsReceiptLineId: 'gr-line-1',
      supplierInvoiceLineId: 'si-line-1',
    });

    expect(tx.purchaseRequestLine.updateMany).toHaveBeenCalledWith({
      where: { id: 'pr-line-1', materialId: null, tenantId: 'tenant-1' },
      data: { materialId: 'material-1' },
    });
    expect(tx.purchaseOrderLine.updateMany).toHaveBeenCalledWith({
      where: { id: 'po-line-1', materialId: null, tenantId: 'tenant-1' },
      data: { materialId: 'material-1' },
    });
    expect(tx.goodsReceiptLine.updateMany).toHaveBeenCalledWith({
      where: { id: 'gr-line-1', materialId: null, tenantId: 'tenant-1' },
      data: { materialId: 'material-1' },
    });
    expect(tx.supplierInvoiceLine.updateMany).toHaveBeenCalledWith({
      where: { id: 'si-line-1', materialId: null, tenantId: 'tenant-1' },
      data: { materialId: 'material-1' },
    });
  });
});
