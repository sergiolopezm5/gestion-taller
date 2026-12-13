import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import { requireDecimal, toDecimal } from '../common/utils/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { DocumentSequenceService } from '../procurement/document-sequence.service';
import { PurchaseRequestsService } from '../purchase-requests/purchase-requests.service';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: DocumentSequenceService,
    private readonly purchaseRequestsService: PurchaseRequestsService,
  ) {}

  list(tenantId: string) {
    return this.prisma.purchaseOrder.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        supplier: true,
        workOrder: { select: { id: true, status: true } },
        vehicle: {
          select: { id: true, plate: true, brand: true, model: true },
        },
        lines: {
          include: {
            material: {
              select: {
                id: true,
                sku: true,
                name: true,
                brand: true,
                unit: true,
              },
            },
            purchaseRequestLine: {
              select: {
                id: true,
                purchaseRequestId: true,
                description: true,
                status: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { orderedAt: 'desc' },
    });
  }

  async getOne(tenantId: string, id: string) {
    const purchaseOrder = await this.prisma.purchaseOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        workOrder: true,
        vehicle: true,
        lines: {
          include: {
            material: true,
            purchaseRequestLine: true,
            purchaseRequestLinks: true,
            goodsReceiptLines: {
              include: {
                goodsReceipt: {
                  select: {
                    id: true,
                    internalNumber: true,
                    receivedAt: true,
                  },
                },
              },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        goodsReceipts: {
          select: {
            id: true,
            internalNumber: true,
            receivedAt: true,
          },
        },
      },
    });
    if (!purchaseOrder) {
      throw new NotFoundException('Purchase order not found');
    }
    return purchaseOrder;
  }

  async create(tenantId: string, dto: CreatePurchaseOrderDto) {
    if (dto.confirm && !dto.supplierId) {
      throw new BadRequestException(
        'supplierId is required to confirm a purchase order',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await this.ensureOptionalLinks(
        tx,
        tenantId,
        dto.supplierId,
        dto.workOrderId,
        dto.vehicleId,
      );
      await this.ensureLineReferences(tx, tenantId, dto.lines);

      const internalNumber =
        dto.internalNumber?.trim() ||
        (await this.sequence.next(tx, tenantId, DocumentType.PURCHASE_ORDER));
      const status = dto.confirm ? 'CONFIRMED' : (dto.status ?? 'DRAFT');

      const purchaseOrder = await tx.purchaseOrder.create({
        data: TenantPrisma.createData(tenantId, {
          supplierId: dto.supplierId?.trim() || null,
          workOrderId: dto.workOrderId?.trim() || null,
          vehicleId: dto.vehicleId?.trim() || null,
          internalNumber,
          poNumber: internalNumber,
          supplierOrderNumber: dto.supplierOrderNumber?.trim() || null,
          status,
          confirmedAt: status === 'CONFIRMED' ? new Date() : null,
          notes: dto.notes?.trim() || null,
          orderedAt: dto.orderedAt ? new Date(dto.orderedAt) : new Date(),
        }),
      });

      if (dto.lines.length > 0) {
        for (const line of dto.lines) {
          const quantity = requireDecimal(line.quantity, 'quantity');
          if (quantity.lessThanOrEqualTo(new Prisma.Decimal(0))) {
            throw new BadRequestException('quantity must be greater than zero');
          }
          const poLine = await tx.purchaseOrderLine.create({
            data: TenantPrisma.createData(tenantId, {
              purchaseOrderId: purchaseOrder.id,
              workOrderId:
                line.workOrderId?.trim() || dto.workOrderId?.trim() || null,
              vehicleId:
                line.vehicleId?.trim() || dto.vehicleId?.trim() || null,
              materialId: line.materialId?.trim() || null,
              purchaseRequestLineId: line.purchaseRequestLineId?.trim() || null,
              quantity,
              unitCost: toDecimal(line.unitCost),
              supplierDiscountPercent: toDecimal(line.supplierDiscountPercent),
              supplierTaxPercent: toDecimal(line.supplierTaxPercent),
              supplierReferenceSnapshot:
                line.supplierReferenceSnapshot?.trim() || null,
              oemReferenceSnapshot: line.oemReferenceSnapshot?.trim() || null,
              estimatedReferenceSnapshot:
                line.estimatedReferenceSnapshot?.trim() || null,
              nameSnapshot: line.nameSnapshot.trim(),
            }),
          });

          if (line.purchaseRequestLineId?.trim()) {
            await this.allocateToRequestLine(
              tx,
              tenantId,
              line.purchaseRequestLineId.trim(),
              poLine.id,
              quantity,
            );
          }
        }
      }

      await this.syncRequestStatusesFromOrder(tx, tenantId, purchaseOrder.id);
      await this.syncStatus(tx, tenantId, purchaseOrder.id);
      return this.getOneWithTx(tx, tenantId, purchaseOrder.id);
    });
  }

  async update(tenantId: string, id: string, dto: UpdatePurchaseOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.purchaseOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: { lines: true },
      });
      if (!current) {
        throw new NotFoundException('Purchase order not found');
      }

      await this.ensureOptionalLinks(
        tx,
        tenantId,
        dto.supplierId === undefined
          ? current.supplierId || undefined
          : dto.supplierId || undefined,
        dto.workOrderId === undefined
          ? current.workOrderId || undefined
          : dto.workOrderId || undefined,
        dto.vehicleId === undefined
          ? current.vehicleId || undefined
          : dto.vehicleId || undefined,
      );

      const shouldConfirm = dto.confirm === true || dto.status === 'CONFIRMED';
      const nextSupplierId =
        dto.supplierId !== undefined
          ? dto.supplierId?.trim() || null
          : current.supplierId;
      if (shouldConfirm && !nextSupplierId) {
        throw new BadRequestException(
          'supplierId is required to confirm a purchase order',
        );
      }

      await tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.supplierId !== undefined
            ? { supplierId: dto.supplierId?.trim() || null }
            : {}),
          ...(dto.workOrderId !== undefined
            ? { workOrderId: dto.workOrderId?.trim() || null }
            : {}),
          ...(dto.vehicleId !== undefined
            ? { vehicleId: dto.vehicleId?.trim() || null }
            : {}),
          ...(dto.supplierOrderNumber !== undefined
            ? { supplierOrderNumber: dto.supplierOrderNumber?.trim() || null }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          ...(dto.orderedAt !== undefined
            ? { orderedAt: new Date(dto.orderedAt) }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(shouldConfirm
            ? {
                status: 'CONFIRMED' as const,
                confirmedAt: current.confirmedAt ?? new Date(),
              }
            : {}),
        },
      });

      if (dto.lines) {
        await this.ensureLineReferences(tx, tenantId, dto.lines);

        const hasReceived = current.lines.some((line) =>
          line.receivedQuantity.greaterThan(new Prisma.Decimal(0)),
        );
        if (hasReceived) {
          throw new BadRequestException(
            'Cannot replace lines in purchase orders that already have received quantities',
          );
        }

        for (const line of current.lines) {
          if (line.purchaseRequestLineId) {
            await tx.purchaseRequestLine.update({
              where: { id: line.purchaseRequestLineId },
              data: {
                orderedQuantity: { decrement: line.quantity },
              },
            });
          }
        }

        await tx.purchaseRequestLineOrderLink.deleteMany({
          where: TenantPrisma.where(tenantId, {
            purchaseOrderLineId: { in: current.lines.map((line) => line.id) },
          }),
        });
        await tx.purchaseOrderLine.deleteMany({
          where: TenantPrisma.where(tenantId, { purchaseOrderId: id }),
        });

        for (const line of dto.lines) {
          if (!line.quantity || !line.nameSnapshot) {
            throw new BadRequestException(
              'Each line requires quantity and nameSnapshot',
            );
          }
          const quantity = requireDecimal(line.quantity, 'quantity');
          if (quantity.lessThanOrEqualTo(new Prisma.Decimal(0))) {
            throw new BadRequestException('quantity must be greater than zero');
          }
          const poLine = await tx.purchaseOrderLine.create({
            data: TenantPrisma.createData(tenantId, {
              purchaseOrderId: id,
              workOrderId:
                line.workOrderId?.trim() ||
                dto.workOrderId?.trim() ||
                current.workOrderId,
              vehicleId:
                line.vehicleId?.trim() ||
                dto.vehicleId?.trim() ||
                current.vehicleId,
              materialId: line.materialId?.trim() || null,
              purchaseRequestLineId: line.purchaseRequestLineId?.trim() || null,
              quantity,
              unitCost: toDecimal(line.unitCost),
              supplierDiscountPercent: toDecimal(line.supplierDiscountPercent),
              supplierTaxPercent: toDecimal(line.supplierTaxPercent),
              supplierReferenceSnapshot:
                line.supplierReferenceSnapshot?.trim() || null,
              oemReferenceSnapshot: line.oemReferenceSnapshot?.trim() || null,
              estimatedReferenceSnapshot:
                line.estimatedReferenceSnapshot?.trim() || null,
              nameSnapshot: line.nameSnapshot.trim(),
            }),
          });
          if (line.purchaseRequestLineId?.trim()) {
            await this.allocateToRequestLine(
              tx,
              tenantId,
              line.purchaseRequestLineId.trim(),
              poLine.id,
              quantity,
            );
          }
        }
      }

      await this.syncRequestStatusesFromOrder(tx, tenantId, id);
      await this.syncStatus(tx, tenantId, id);

      return this.getOneWithTx(tx, tenantId, id);
    });
  }

  async confirm(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: { lines: true },
      });
      if (!order) throw new NotFoundException('Purchase order not found');
      if (!order.supplierId) {
        throw new BadRequestException(
          'supplierId is required to confirm a purchase order',
        );
      }

      await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: order.status === 'RECEIVED' ? 'RECEIVED' : 'CONFIRMED',
          confirmedAt: order.confirmedAt ?? new Date(),
        },
      });

      await this.syncStatus(tx, tenantId, id);
      return this.getOneWithTx(tx, tenantId, id);
    });
  }

  async remove(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: {
          goodsReceipts: { select: { id: true } },
          lines: {
            include: {
              goodsReceiptLines: { select: { id: true } },
              supplierInvoiceLines: { select: { id: true } },
            },
          },
        },
      });
      if (!order) throw new NotFoundException('Purchase order not found');
      if (order.status !== 'DRAFT') {
        throw new BadRequestException(
          'Solo se pueden eliminar pedidos en borrador',
        );
      }
      if (order.goodsReceipts.length > 0) {
        throw new BadRequestException('El pedido tiene albaranes vinculados');
      }
      for (const line of order.lines) {
        if (line.receivedQuantity.greaterThan(new Prisma.Decimal(0))) {
          throw new BadRequestException(
            'El pedido ya tiene cantidades recibidas',
          );
        }
        if (
          line.goodsReceiptLines.length > 0 ||
          line.supplierInvoiceLines.length > 0
        ) {
          throw new BadRequestException(
            'El pedido está vinculado a albaranes o facturas',
          );
        }
      }

      const requestIds = new Set<string>();
      for (const line of order.lines) {
        if (!line.purchaseRequestLineId) continue;
        const requestLine = await tx.purchaseRequestLine.findFirst({
          where: TenantPrisma.where(tenantId, {
            id: line.purchaseRequestLineId,
          }),
          select: { id: true, purchaseRequestId: true },
        });
        if (!requestLine) continue;
        await tx.purchaseRequestLine.update({
          where: { id: requestLine.id },
          data: {
            orderedQuantity: { decrement: line.quantity },
          },
        });
        requestIds.add(requestLine.purchaseRequestId);
      }

      await tx.purchaseOrder.delete({ where: { id } });
      for (const requestId of requestIds) {
        await this.purchaseRequestsService.syncRequestStatuses(
          tx,
          tenantId,
          requestId,
        );
      }

      return { id, deleted: true };
    });
  }

  async syncStatus(
    tx: Prisma.TransactionClient,
    tenantId: string,
    purchaseOrderId: string,
  ) {
    const order = await tx.purchaseOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: purchaseOrderId }),
      include: {
        lines: {
          select: {
            quantity: true,
            receivedQuantity: true,
          },
        },
      },
    });
    if (!order || order.status === 'CANCELLED') return;
    if (!order.lines.length) return;

    const allReceived = order.lines.every((line) =>
      line.receivedQuantity.greaterThanOrEqualTo(line.quantity),
    );
    const anyReceived = order.lines.some((line) =>
      line.receivedQuantity.greaterThan(new Prisma.Decimal(0)),
    );

    let next = order.status;
    if (allReceived) next = 'RECEIVED';
    else if (anyReceived) next = 'PARTIALLY_RECEIVED';

    if (next !== order.status) {
      await tx.purchaseOrder.update({
        where: { id: purchaseOrderId },
        data: { status: next },
      });
    }
  }

  private async allocateToRequestLine(
    tx: Prisma.TransactionClient,
    tenantId: string,
    purchaseRequestLineId: string,
    purchaseOrderLineId: string,
    quantity: Prisma.Decimal,
  ) {
    const requestLine = await tx.purchaseRequestLine.findFirst({
      where: TenantPrisma.where(tenantId, { id: purchaseRequestLineId }),
    });
    if (!requestLine) {
      throw new NotFoundException('Purchase request line not found');
    }
    const remaining = requestLine.quantity.minus(requestLine.orderedQuantity);
    if (quantity.greaterThan(remaining)) {
      throw new BadRequestException(
        `Line ${requestLine.id} exceeds remaining quantity (${remaining.toString()})`,
      );
    }

    await tx.purchaseRequestLine.update({
      where: { id: requestLine.id },
      data: {
        orderedQuantity: requestLine.orderedQuantity.plus(quantity),
      },
    });

    await tx.purchaseRequestLineOrderLink.create({
      data: TenantPrisma.createData(tenantId, {
        purchaseRequestLineId,
        purchaseOrderLineId,
        quantity,
      }),
    });
  }

  private async syncRequestStatusesFromOrder(
    tx: Prisma.TransactionClient,
    tenantId: string,
    purchaseOrderId: string,
  ) {
    const lineRefs = await tx.purchaseOrderLine.findMany({
      where: TenantPrisma.where(tenantId, {
        purchaseOrderId,
        purchaseRequestLineId: { not: null },
      }),
      select: { purchaseRequestLineId: true },
    });
    const requestLineIds = Array.from(
      new Set(
        lineRefs
          .map((item) => item.purchaseRequestLineId)
          .filter((value): value is string => Boolean(value)),
      ),
    );
    if (!requestLineIds.length) return;

    const requestIds = await tx.purchaseRequestLine.findMany({
      where: TenantPrisma.where(tenantId, { id: { in: requestLineIds } }),
      select: { purchaseRequestId: true },
      distinct: ['purchaseRequestId'],
    });

    for (const item of requestIds) {
      await this.purchaseRequestsService.syncRequestStatuses(
        tx,
        tenantId,
        item.purchaseRequestId,
      );
    }
  }

  private async ensureOptionalLinks(
    tx: Prisma.TransactionClient,
    tenantId: string,
    supplierId?: string | null,
    workOrderId?: string | null,
    vehicleId?: string | null,
  ) {
    if (supplierId) {
      const supplier = await tx.supplier.findFirst({
        where: TenantPrisma.where(tenantId, { id: supplierId }),
        select: { id: true },
      });
      if (!supplier) throw new NotFoundException('Supplier not found');
    }
    if (workOrderId) {
      const workOrder = await tx.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id: workOrderId }),
        select: { id: true },
      });
      if (!workOrder) throw new NotFoundException('Work order not found');
    }
    if (vehicleId) {
      const vehicle = await tx.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: vehicleId }),
        select: { id: true },
      });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
    }
  }

  private async ensureLineReferences(
    tx: Prisma.TransactionClient,
    tenantId: string,
    lines: Array<{
      materialId?: string | null;
      purchaseRequestLineId?: string | null;
      workOrderId?: string | null;
      vehicleId?: string | null;
    }>,
  ) {
    const materialIds = Array.from(
      new Set(
        lines
          .map((line) => line.materialId?.trim())
          .filter((value): value is string => Boolean(value)),
      ),
    );
    if (materialIds.length > 0) {
      const count = await tx.material.count({
        where: TenantPrisma.where(tenantId, { id: { in: materialIds } }),
      });
      if (count !== materialIds.length) {
        throw new NotFoundException('One or more materials were not found');
      }
    }

    const requestLineIds = Array.from(
      new Set(
        lines
          .map((line) => line.purchaseRequestLineId?.trim())
          .filter((value): value is string => Boolean(value)),
      ),
    );
    if (requestLineIds.length > 0) {
      const count = await tx.purchaseRequestLine.count({
        where: TenantPrisma.where(tenantId, { id: { in: requestLineIds } }),
      });
      if (count !== requestLineIds.length) {
        throw new NotFoundException(
          'One or more purchase request lines were not found',
        );
      }
    }

    const workOrderIds = Array.from(
      new Set(
        lines
          .map((line) => line.workOrderId?.trim())
          .filter((value): value is string => Boolean(value)),
      ),
    );
    if (workOrderIds.length > 0) {
      const count = await tx.workOrder.count({
        where: TenantPrisma.where(tenantId, { id: { in: workOrderIds } }),
      });
      if (count !== workOrderIds.length) {
        throw new NotFoundException('One or more work orders were not found');
      }
    }

    const vehicleIds = Array.from(
      new Set(
        lines
          .map((line) => line.vehicleId?.trim())
          .filter((value): value is string => Boolean(value)),
      ),
    );
    if (vehicleIds.length > 0) {
      const count = await tx.vehicle.count({
        where: TenantPrisma.where(tenantId, { id: { in: vehicleIds } }),
      });
      if (count !== vehicleIds.length) {
        throw new NotFoundException('One or more vehicles were not found');
      }
    }
  }

  private getOneWithTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
  ) {
    return tx.purchaseOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        workOrder: true,
        vehicle: true,
        lines: {
          include: {
            material: true,
            purchaseRequestLine: true,
            purchaseRequestLinks: true,
            goodsReceiptLines: {
              include: {
                goodsReceipt: {
                  select: {
                    id: true,
                    internalNumber: true,
                    receivedAt: true,
                  },
                },
              },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        goodsReceipts: true,
      },
    });
  }
}
