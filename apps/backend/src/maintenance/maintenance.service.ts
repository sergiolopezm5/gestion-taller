import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DocumentType, InventoryMovementReason, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { deleteWorkOrderTx } from '../work-orders/lib/delete-work-order';
import { PurgeDataDto } from './dto/purge-data.dto';
import {
  ForceDeletableDocumentType,
  ProcurementForceDeleteService,
} from './procurement-force-delete.service';

type Db = Prisma.TransactionClient | PrismaService;

export type LinkedDocument = {
  type: ForceDeletableDocumentType;
  id: string;
  internalNumber: string;
  status: string | null;
};

/** Palabra que hay que escribir para confirmar la limpieza masiva. */
export const PURGE_CONFIRMATION_WORD = 'BORRAR';

/** Movimientos de stock que generan las OT. */
const WORK_ORDER_MOVEMENT_REASONS: InventoryMovementReason[] = [
  'WORKORDER_RESERVE',
  'WORKORDER_CONSUME',
  'WORKORDER_RELEASE',
  'WORKORDER_REVERT',
];

/** Movimientos de stock que generan los documentos de compra. */
const DOCUMENT_MOVEMENT_REASONS: InventoryMovementReason[] = [
  'PURCHASE_RECEIPT',
  'PURCHASE_IN',
  'SUPPLIER_RETURN_OUT',
];

const DOCUMENT_SEQUENCE_TYPES: DocumentType[] = [
  'PURCHASE_REQUEST',
  'PURCHASE_ORDER',
  'GOODS_RECEIPT',
  'SUPPLIER_INVOICE',
  'SUPPLIER_RETURN',
  'SUPPLIER_RECTIFICATION_INVOICE',
];

/** Orden de borrado: de lo último del circuito de compra a lo primero. */
const DELETE_ORDER: ForceDeletableDocumentType[] = [
  'supplier-rectification-invoices',
  'supplier-returns',
  'supplier-invoices',
  'goods-receipts',
  'purchase-orders',
  'purchase-requests',
];

/**
 * Herramientas de superadministrador para borrar de verdad: OT y documentos
 * que el borrado normal protege, y la limpieza masiva de citas, OT y
 * documentos. Clientes, vehículos, materiales y proveedores no se tocan.
 */
@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly procurement: ProcurementForceDeleteService,
  ) {}

  // ---------------------------------------------------------------- OT

  /** Qué se llevaría por delante el borrado forzado de una OT. */
  async workOrderImpact(tenantId: string, id: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: {
        id: true,
        internalNumber: true,
        invoicedAt: true,
        invoiceNumber: true,
      },
    });
    if (!workOrder) throw new NotFoundException('Orden no encontrada');

    const [documents, consumedParts, timeEntries] = await Promise.all([
      this.linkedDocuments(this.prisma, tenantId, id),
      this.prisma.workOrderPart.count({
        where: TenantPrisma.where(tenantId, {
          workOrderId: id,
          stockEffect: 'CONSUME',
          inventoryMovementId: { not: null },
        }),
      }),
      this.prisma.timeEntry.count({
        where: TenantPrisma.where(tenantId, { workOrderId: id }),
      }),
    ]);

    return {
      id: workOrder.id,
      internalNumber: workOrder.internalNumber,
      invoiced: Boolean(workOrder.invoicedAt),
      invoiceNumber: workOrder.invoiceNumber,
      documents,
      consumedParts,
      timeEntries,
    };
  }

  async forceDeleteWorkOrder(
    tenantId: string,
    id: string,
    options: { deleteDocuments: boolean },
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const workOrder = await tx.workOrder.findFirst({
          where: TenantPrisma.where(tenantId, { id }),
          select: { id: true, internalNumber: true },
        });
        if (!workOrder) throw new NotFoundException('Orden no encontrada');

        let deletedDocuments = 0;
        if (options.deleteDocuments) {
          const documents = await this.linkedDocuments(tx, tenantId, id);
          for (const type of DELETE_ORDER) {
            for (const document of documents.filter(
              (doc) => doc.type === type,
            )) {
              await this.procurement.forceDelete(
                tx,
                tenantId,
                type,
                document.id,
              );
              deletedDocuments += 1;
            }
          }
        }

        // Los documentos que se conservan pierden el vínculo con la OT.
        await deleteWorkOrderTx(tx, tenantId, workOrder);
        return { success: true, deletedDocuments };
      },
      { timeout: 60_000 },
    );
  }

  // ---------------------------------------------------------- Documentos

  async forceDeleteDocument(tenantId: string, type: string, id: string) {
    await this.prisma.$transaction(
      (tx) => this.procurement.forceDelete(tx, tenantId, type, id),
      { timeout: 60_000 },
    );
    return { id, deleted: true };
  }

  /**
   * Documentos de compra ligados a una OT, por cabecera o por alguna línea.
   * Incluye las rectificativas de sus facturas, que se borran con ellas.
   */
  private async linkedDocuments(
    db: Db,
    tenantId: string,
    workOrderId: string,
  ): Promise<LinkedDocument[]> {
    const linked = {
      OR: [{ workOrderId }, { lines: { some: { workOrderId } } }],
    };
    const select = { id: true, internalNumber: true } as const;

    const [requests, orders, receipts, invoices, returns] = await Promise.all([
      db.purchaseRequest.findMany({
        where: TenantPrisma.where(tenantId, linked),
        select: { ...select, status: true },
        orderBy: { createdAt: 'asc' },
      }),
      db.purchaseOrder.findMany({
        where: TenantPrisma.where(tenantId, linked),
        select: { ...select, status: true },
        orderBy: { createdAt: 'asc' },
      }),
      db.goodsReceipt.findMany({
        where: TenantPrisma.where(tenantId, linked),
        select,
        orderBy: { createdAt: 'asc' },
      }),
      db.supplierInvoice.findMany({
        where: TenantPrisma.where(tenantId, linked),
        select,
        orderBy: { createdAt: 'asc' },
      }),
      db.supplierReturn.findMany({
        where: TenantPrisma.where(tenantId, linked),
        select: { ...select, status: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const rectifications =
      invoices.length > 0
        ? await db.supplierRectificationInvoice.findMany({
            where: TenantPrisma.where(tenantId, {
              supplierInvoiceId: { in: invoices.map((invoice) => invoice.id) },
            }),
            select,
            orderBy: { createdAt: 'asc' },
          })
        : [];

    const withType = (
      type: ForceDeletableDocumentType,
      items: Array<{ id: string; internalNumber: string; status?: string }>,
    ): LinkedDocument[] =>
      items.map((item) => ({
        type,
        id: item.id,
        internalNumber: item.internalNumber,
        status: item.status ?? null,
      }));

    return [
      ...withType('purchase-requests', requests),
      ...withType('purchase-orders', orders),
      ...withType('goods-receipts', receipts),
      ...withType('supplier-invoices', invoices),
      ...withType('supplier-returns', returns),
      ...withType('supplier-rectification-invoices', rectifications),
    ];
  }

  // ------------------------------------------------------ Limpieza masiva

  async summary(tenantId: string) {
    const where = TenantPrisma.where(tenantId);
    const [
      appointments,
      workOrders,
      invoicedWorkOrders,
      purchaseRequests,
      purchaseOrders,
      goodsReceipts,
      supplierInvoices,
      supplierReturns,
      supplierRectificationInvoices,
      customers,
      vehicles,
    ] = await Promise.all([
      this.prisma.appointment.count({ where }),
      this.prisma.workOrder.count({ where }),
      this.prisma.workOrder.count({
        where: TenantPrisma.where(tenantId, { invoicedAt: { not: null } }),
      }),
      this.prisma.purchaseRequest.count({ where }),
      this.prisma.purchaseOrder.count({ where }),
      this.prisma.goodsReceipt.count({ where }),
      this.prisma.supplierInvoice.count({ where }),
      this.prisma.supplierReturn.count({ where }),
      this.prisma.supplierRectificationInvoice.count({ where }),
      this.prisma.customer.count({ where }),
      this.prisma.vehicle.count({ where }),
    ]);

    return {
      appointments,
      workOrders,
      invoicedWorkOrders,
      documents: {
        purchaseRequests,
        purchaseOrders,
        goodsReceipts,
        supplierInvoices,
        supplierReturns,
        supplierRectificationInvoices,
      },
      kept: { customers, vehicles },
    };
  }

  async purge(tenantId: string, dto: PurgeDataDto) {
    if (dto.confirmation?.trim().toUpperCase() !== PURGE_CONFIRMATION_WORD) {
      throw new BadRequestException(
        `Escribe ${PURGE_CONFIRMATION_WORD} para confirmar la limpieza`,
      );
    }
    if (!dto.appointments && !dto.workOrders && !dto.documents) {
      throw new BadRequestException('Elige qué quieres borrar');
    }

    return this.prisma.$transaction(
      async (tx) => {
        const where = (extra: Record<string, unknown> = {}) =>
          TenantPrisma.where(tenantId, extra);
        const result = {
          appointments: 0,
          workOrders: 0,
          documents: 0,
          stockMovementsReverted: 0,
        };

        if (dto.documents) {
          // Las rectificativas primero: dependen de facturas y devoluciones.
          const deleted = [
            await tx.supplierRectificationInvoice.deleteMany({
              where: where(),
            }),
            await tx.supplierReturn.deleteMany({ where: where() }),
            await tx.supplierInvoice.deleteMany({ where: where() }),
            await tx.goodsReceipt.deleteMany({ where: where() }),
            await tx.purchaseOrder.deleteMany({ where: where() }),
            await tx.purchaseRequest.deleteMany({ where: where() }),
          ];
          result.documents = deleted.reduce((sum, item) => sum + item.count, 0);
        }

        if (dto.workOrders) {
          await tx.timeEntry.deleteMany({ where: where() });
          await tx.workOrderPart.deleteMany({ where: where() });
          await tx.workOrderServiceLabor.deleteMany({ where: where() });
          await tx.workOrderService.deleteMany({ where: where() });
          await tx.workOrderInspection.deleteMany({ where: where() });
          await tx.workOrderConsent.deleteMany({ where: where() });
          await tx.workOrderStagingAssignment.deleteMany({ where: where() });
          await tx.workOrderStatusHistory.deleteMany({ where: where() });
          await tx.workSlot.deleteMany({
            where: where({ workOrderId: { not: null } }),
          });
          await tx.appointment.updateMany({
            where: where({ workOrderId: { not: null } }),
            data: { workOrderId: null },
          });
          // Si se conservan los documentos de compra, pierden el vínculo con la OT.
          const deleted = await tx.workOrder.deleteMany({ where: where() });
          result.workOrders = deleted.count;
        }

        if (dto.appointments) {
          if (!dto.workOrders) {
            // Las visitas que ya pasaron a una OT se quedan en la OT.
            await tx.workSlot.updateMany({
              where: where({
                appointmentId: { not: null },
                workOrderId: { not: null },
              }),
              data: { appointmentId: null },
            });
          }
          // Sus trabajos y visitas se borran en cascada.
          const deleted = await tx.appointment.deleteMany({ where: where() });
          result.appointments = deleted.count;
        }

        if (dto.revertStock) {
          const reasons = [
            ...(dto.workOrders ? WORK_ORDER_MOVEMENT_REASONS : []),
            ...(dto.documents ? DOCUMENT_MOVEMENT_REASONS : []),
          ];
          result.stockMovementsReverted = await this.revertMovementsByReason(
            tx,
            tenantId,
            reasons,
          );
        }

        if (dto.resetNumbering) {
          const types: DocumentType[] = [
            ...(dto.workOrders
              ? (['WORK_ORDER', 'INVOICE'] as DocumentType[])
              : []),
            ...(dto.documents ? DOCUMENT_SEQUENCE_TYPES : []),
          ];
          if (types.length > 0) {
            await tx.documentSequence.deleteMany({
              where: where({ documentType: { in: types } }),
            });
          }
        }

        return result;
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  }

  /**
   * Deja el stock como si esos movimientos no hubieran existido: resta su
   * efecto de cada artículo y los borra. Solo se usa cuando se ha borrado todo
   * lo que los generó (todas las OT o todos los documentos de compra).
   */
  private async revertMovementsByReason(
    tx: Prisma.TransactionClient,
    tenantId: string,
    reasons: InventoryMovementReason[],
  ) {
    if (reasons.length === 0) return 0;
    const where = TenantPrisma.where(tenantId, { reason: { in: reasons } });
    const totals = await tx.inventoryMovement.groupBy({
      by: ['inventoryItemId'],
      where,
      _sum: { deltaOnHand: true, deltaReserved: true },
    });
    for (const total of totals) {
      await tx.inventoryItem.updateMany({
        where: TenantPrisma.where(tenantId, { id: total.inventoryItemId }),
        data: {
          onHand: { decrement: total._sum.deltaOnHand ?? 0 },
          reserved: { decrement: total._sum.deltaReserved ?? 0 },
        },
      });
    }
    const deleted = await tx.inventoryMovement.deleteMany({ where });
    return deleted.count;
  }
}
