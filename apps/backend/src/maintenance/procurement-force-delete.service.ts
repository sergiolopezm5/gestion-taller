import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { collectLinkedPurchaseRequestLineIds } from '../procurement/lib/procurement-material-linking.util';
import { PurchaseRequestsService } from '../purchase-requests/purchase-requests.service';

type Tx = Prisma.TransactionClient;

export const FORCE_DELETABLE_DOCUMENT_TYPES = [
  'purchase-requests',
  'purchase-orders',
  'goods-receipts',
  'supplier-invoices',
  'supplier-returns',
  'supplier-rectification-invoices',
] as const;

export type ForceDeletableDocumentType =
  (typeof FORCE_DELETABLE_DOCUMENT_TYPES)[number];

export function isForceDeletableDocumentType(
  value: string,
): value is ForceDeletableDocumentType {
  return (FORCE_DELETABLE_DOCUMENT_TYPES as readonly string[]).includes(value);
}

const ZERO = new Prisma.Decimal(0);

function minusClamped(value: Prisma.Decimal, quantity: Prisma.Decimal) {
  const next = value.minus(quantity);
  return next.lessThan(ZERO) ? ZERO : next;
}

/** Pedidos y solicitudes cuyas cantidades se han tocado y hay que recalcular. */
type Touched = { orderIds: Set<string>; requestIds: Set<string> };

/**
 * Borrado forzado de documentos de compra (solo superadministrador).
 *
 * A diferencia del borrado normal, no exige que el documento esté en borrador
 * ni sin vínculos. Para dejar todo coherente:
 * - devuelve el stock que movió el documento y borra esos movimientos;
 * - descuenta lo pedido/recibido en los pedidos y solicitudes de origen y
 *   recalcula su estado;
 * - los documentos posteriores se conservan: la base de datos les quita el
 *   vínculo (ON DELETE SET NULL). Solo las facturas rectificativas se borran
 *   con su factura, porque no existen sin ella.
 */
@Injectable()
export class ProcurementForceDeleteService {
  constructor(private readonly purchaseRequests: PurchaseRequestsService) {}

  async forceDelete(
    tx: Tx,
    tenantId: string,
    type: string,
    id: string,
  ): Promise<void> {
    if (!isForceDeletableDocumentType(type)) {
      throw new BadRequestException('Tipo de documento no válido');
    }
    switch (type) {
      case 'purchase-requests':
        return this.deletePurchaseRequest(tx, tenantId, id);
      case 'purchase-orders':
        return this.deletePurchaseOrder(tx, tenantId, id);
      case 'goods-receipts':
        return this.deleteGoodsReceipt(tx, tenantId, id);
      case 'supplier-invoices':
        return this.deleteSupplierInvoice(tx, tenantId, id);
      case 'supplier-returns':
        return this.deleteSupplierReturn(tx, tenantId, id);
      case 'supplier-rectification-invoices':
        return this.deleteRectificationInvoice(tx, tenantId, id);
    }
  }

  async deletePurchaseRequest(tx: Tx, tenantId: string, id: string) {
    const request = await tx.purchaseRequest.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true },
    });
    if (!request)
      throw new NotFoundException('Solicitud de compra no encontrada');
    // Sus líneas y los enlaces con pedidos se borran en cascada; pedidos,
    // albaranes y facturas que salieron de ella se conservan sin el vínculo.
    await tx.purchaseRequest.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });
  }

  async deletePurchaseOrder(tx: Tx, tenantId: string, id: string) {
    const order = await tx.purchaseOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: {
        id: true,
        lines: {
          select: {
            quantity: true,
            purchaseRequestLineId: true,
            purchaseRequestLinks: {
              select: { purchaseRequestLineId: true, quantity: true },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');

    // Lo que este pedido cubría de cada línea de solicitud vuelve a estar pendiente de pedir.
    const orderedByRequestLine = new Map<string, Prisma.Decimal>();
    const add = (requestLineId: string, quantity: Prisma.Decimal) =>
      orderedByRequestLine.set(
        requestLineId,
        (orderedByRequestLine.get(requestLineId) ?? ZERO).plus(quantity),
      );
    for (const line of order.lines) {
      if (line.purchaseRequestLinks.length > 0) {
        for (const link of line.purchaseRequestLinks) {
          add(link.purchaseRequestLineId, link.quantity);
        }
      } else if (line.purchaseRequestLineId) {
        add(line.purchaseRequestLineId, line.quantity);
      }
    }

    const touched: Touched = { orderIds: new Set(), requestIds: new Set() };
    for (const [requestLineId, quantity] of orderedByRequestLine) {
      const requestLine = await tx.purchaseRequestLine.findFirst({
        where: TenantPrisma.where(tenantId, { id: requestLineId }),
        select: { id: true, purchaseRequestId: true, orderedQuantity: true },
      });
      if (!requestLine) continue;
      await tx.purchaseRequestLine.updateMany({
        where: TenantPrisma.where(tenantId, { id: requestLine.id }),
        data: {
          orderedQuantity: minusClamped(requestLine.orderedQuantity, quantity),
        },
      });
      touched.requestIds.add(requestLine.purchaseRequestId);
    }

    // Albaranes y facturas del pedido se conservan sin el vínculo.
    await tx.purchaseOrder.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });
    await this.resync(tx, tenantId, touched);
  }

  async deleteGoodsReceipt(tx: Tx, tenantId: string, id: string) {
    const receipt = await tx.goodsReceipt.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: {
        id: true,
        lines: {
          select: {
            quantity: true,
            inventoryMovementId: true,
            purchaseOrderLineId: true,
            purchaseRequestLineId: true,
          },
        },
      },
    });
    if (!receipt) throw new NotFoundException('Albarán no encontrado');

    const touched: Touched = { orderIds: new Set(), requestIds: new Set() };
    const movementIds: string[] = [];
    for (const line of receipt.lines) {
      // Solo las líneas confirmadas sumaron stock y cantidades recibidas.
      if (!line.inventoryMovementId) continue;
      movementIds.push(line.inventoryMovementId);
      const orderLine = await this.decrementOrderLineReceived(
        tx,
        tenantId,
        line.purchaseOrderLineId,
        line.quantity,
        touched,
      );
      for (const requestLineId of collectLinkedPurchaseRequestLineIds(
        line.purchaseRequestLineId,
        orderLine?.purchaseRequestLineId,
      )) {
        await this.decrementRequestLineReceived(
          tx,
          tenantId,
          requestLineId,
          line.quantity,
          touched,
        );
      }
    }

    // Facturas y devoluciones que lo usaban se conservan sin el vínculo.
    await tx.goodsReceipt.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });
    await this.revertMovements(tx, tenantId, movementIds);
    await this.resync(tx, tenantId, touched);
  }

  async deleteSupplierInvoice(tx: Tx, tenantId: string, id: string) {
    const invoice = await tx.supplierInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: {
        id: true,
        lines: {
          select: {
            quantity: true,
            inventoryMovementId: true,
            purchaseOrderLineId: true,
            purchaseRequestLineId: true,
          },
        },
      },
    });
    if (!invoice)
      throw new NotFoundException('Factura de proveedor no encontrada');

    const touched: Touched = { orderIds: new Set(), requestIds: new Set() };
    const movementIds: string[] = [];
    for (const line of invoice.lines) {
      // Factura sin albarán: la propia factura dio entrada al material.
      if (!line.inventoryMovementId) continue;
      movementIds.push(line.inventoryMovementId);
      await this.decrementOrderLineReceived(
        tx,
        tenantId,
        line.purchaseOrderLineId,
        line.quantity,
        touched,
      );
      if (line.purchaseRequestLineId) {
        await this.decrementRequestLineReceived(
          tx,
          tenantId,
          line.purchaseRequestLineId,
          line.quantity,
          touched,
        );
      }
    }

    // Sus rectificativas se borran en cascada; las devoluciones se conservan.
    await tx.supplierInvoice.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });
    await this.revertMovements(tx, tenantId, movementIds);
    await this.resync(tx, tenantId, touched);
  }

  async deleteSupplierReturn(tx: Tx, tenantId: string, id: string) {
    const record = await tx.supplierReturn.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true, lines: { select: { inventoryMovementId: true } } },
    });
    if (!record) throw new NotFoundException('Devolución no encontrada');

    const movementIds = record.lines
      .map((line) => line.inventoryMovementId)
      .filter((value): value is string => Boolean(value));

    // Las rectificativas que la citaban se conservan sin el vínculo.
    await tx.supplierReturn.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });
    await this.revertMovements(tx, tenantId, movementIds);
  }

  async deleteRectificationInvoice(tx: Tx, tenantId: string, id: string) {
    const current = await tx.supplierRectificationInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true },
    });
    if (!current)
      throw new NotFoundException('Factura rectificativa no encontrada');
    await tx.supplierRectificationInvoice.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });
  }

  /** Deshace en el inventario los movimientos indicados y los borra. */
  async revertMovements(tx: Tx, tenantId: string, movementIds: string[]) {
    if (movementIds.length === 0) return;
    const movements = await tx.inventoryMovement.findMany({
      where: TenantPrisma.where(tenantId, { id: { in: movementIds } }),
      select: {
        id: true,
        inventoryItemId: true,
        deltaOnHand: true,
        deltaReserved: true,
      },
    });
    for (const movement of movements) {
      await tx.inventoryItem.updateMany({
        where: TenantPrisma.where(tenantId, { id: movement.inventoryItemId }),
        data: {
          onHand: { decrement: movement.deltaOnHand },
          reserved: { decrement: movement.deltaReserved },
        },
      });
    }
    await tx.inventoryMovement.deleteMany({
      where: TenantPrisma.where(tenantId, {
        id: { in: movements.map((movement) => movement.id) },
      }),
    });
  }

  private async decrementOrderLineReceived(
    tx: Tx,
    tenantId: string,
    purchaseOrderLineId: string | null,
    quantity: Prisma.Decimal,
    touched: Touched,
  ) {
    if (!purchaseOrderLineId) return null;
    const orderLine = await tx.purchaseOrderLine.findFirst({
      where: TenantPrisma.where(tenantId, { id: purchaseOrderLineId }),
      select: {
        id: true,
        purchaseOrderId: true,
        purchaseRequestLineId: true,
        receivedQuantity: true,
      },
    });
    if (!orderLine) return null;
    await tx.purchaseOrderLine.updateMany({
      where: TenantPrisma.where(tenantId, { id: orderLine.id }),
      data: {
        receivedQuantity: minusClamped(orderLine.receivedQuantity, quantity),
      },
    });
    touched.orderIds.add(orderLine.purchaseOrderId);
    return orderLine;
  }

  private async decrementRequestLineReceived(
    tx: Tx,
    tenantId: string,
    purchaseRequestLineId: string,
    quantity: Prisma.Decimal,
    touched: Touched,
  ) {
    const requestLine = await tx.purchaseRequestLine.findFirst({
      where: TenantPrisma.where(tenantId, { id: purchaseRequestLineId }),
      select: { id: true, purchaseRequestId: true, receivedQuantity: true },
    });
    if (!requestLine) return;
    await tx.purchaseRequestLine.updateMany({
      where: TenantPrisma.where(tenantId, { id: requestLine.id }),
      data: {
        receivedQuantity: minusClamped(requestLine.receivedQuantity, quantity),
      },
    });
    touched.requestIds.add(requestLine.purchaseRequestId);
  }

  /** Recalcula el estado de los pedidos y solicitudes afectados. */
  private async resync(tx: Tx, tenantId: string, touched: Touched) {
    for (const orderId of touched.orderIds) {
      const order = await tx.purchaseOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id: orderId }),
        select: {
          status: true,
          lines: { select: { quantity: true, receivedQuantity: true } },
        },
      });
      if (!order || order.status === 'DRAFT' || order.status === 'CANCELLED') {
        continue;
      }
      const anyReceived = order.lines.some((line) =>
        line.receivedQuantity.greaterThan(ZERO),
      );
      const allReceived =
        order.lines.length > 0 &&
        order.lines.every((line) =>
          line.receivedQuantity.greaterThanOrEqualTo(line.quantity),
        );
      const next = allReceived
        ? 'RECEIVED'
        : anyReceived
          ? 'PARTIALLY_RECEIVED'
          : 'CONFIRMED';
      if (next !== order.status) {
        await tx.purchaseOrder.updateMany({
          where: TenantPrisma.where(tenantId, { id: orderId }),
          data: { status: next },
        });
      }
    }

    for (const requestId of touched.requestIds) {
      await this.purchaseRequests.syncRequestStatuses(tx, tenantId, requestId);
      // Una solicitud que ya se había enviado no vuelve a borrador al quedarse sin pedido.
      const reverted = await tx.purchaseRequest.updateMany({
        where: TenantPrisma.where(tenantId, {
          id: requestId,
          status: 'DRAFT',
          requestedAt: { not: null },
        }),
        data: { status: 'REQUESTED' },
      });
      if (reverted.count > 0) {
        await tx.purchaseRequestLine.updateMany({
          where: TenantPrisma.where(tenantId, {
            purchaseRequestId: requestId,
            status: 'DRAFT',
          }),
          data: { status: 'REQUESTED' },
        });
      }
    }
  }
}
