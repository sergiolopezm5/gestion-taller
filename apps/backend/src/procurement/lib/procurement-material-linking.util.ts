import { Prisma } from '@prisma/client';
import { TenantPrisma } from '../../prisma/tenant-prisma';

export type ProcurementMaterialLinkIds = {
  purchaseRequestLineId?: string | null;
  purchaseOrderLineId?: string | null;
  goodsReceiptLineId?: string | null;
  supplierInvoiceLineId?: string | null;
};

export function collectLinkedPurchaseRequestLineIds(
  directPurchaseRequestLineId?: string | null,
  purchaseOrderPurchaseRequestLineId?: string | null,
) {
  const ids = new Set<string>();
  for (const candidate of [
    directPurchaseRequestLineId,
    purchaseOrderPurchaseRequestLineId,
  ]) {
    const normalized = candidate?.trim();
    if (normalized) ids.add(normalized);
  }
  return Array.from(ids);
}

export async function propagateMaterialIdToLinkedLines(
  tx: Prisma.TransactionClient,
  tenantId: string,
  materialId: string,
  ids: ProcurementMaterialLinkIds,
) {
  const purchaseRequestLineId = ids.purchaseRequestLineId?.trim();
  if (purchaseRequestLineId) {
    await tx.purchaseRequestLine.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: purchaseRequestLineId,
        materialId: null,
      }),
      data: { materialId },
    });
  }

  const purchaseOrderLineId = ids.purchaseOrderLineId?.trim();
  if (purchaseOrderLineId) {
    await tx.purchaseOrderLine.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: purchaseOrderLineId,
        materialId: null,
      }),
      data: { materialId },
    });
  }

  const goodsReceiptLineId = ids.goodsReceiptLineId?.trim();
  if (goodsReceiptLineId) {
    await tx.goodsReceiptLine.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: goodsReceiptLineId,
        materialId: null,
      }),
      data: { materialId },
    });
  }

  const supplierInvoiceLineId = ids.supplierInvoiceLineId?.trim();
  if (supplierInvoiceLineId) {
    await tx.supplierInvoiceLine.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: supplierInvoiceLineId,
        materialId: null,
      }),
      data: { materialId },
    });
  }
}
