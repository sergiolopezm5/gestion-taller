import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DocumentType, Prisma, PurchaseRequestStatus } from '@prisma/client';
import { requireDecimal, toDecimal } from '../common/utils/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { WORK_ORDER_INVOICED_MESSAGE } from '../work-orders/lib/work-order-edit-guard';
import { DocumentSequenceService } from '../procurement/document-sequence.service';
import { ConvertPurchaseRequestDto } from './dto/convert-purchase-request.dto';
import {
  CreatePurchaseRequestDto,
  PurchaseRequestStatusDto,
} from './dto/create-purchase-request.dto';
import { UpdatePurchaseRequestDto } from './dto/update-purchase-request.dto';

@Injectable()
export class PurchaseRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: DocumentSequenceService,
  ) {}

  list(tenantId: string) {
    return this.prisma.purchaseRequest.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        workOrder: {
          select: { id: true, internalNumber: true, status: true },
        },
        vehicle: {
          select: {
            id: true,
            plate: true,
            brand: true,
            model: true,
            vin: true,
          },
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
            purchaseOrderLinks: {
              include: {
                purchaseOrderLine: {
                  include: {
                    purchaseOrder: {
                      select: {
                        id: true,
                        internalNumber: true,
                        status: true,
                      },
                    },
                  },
                },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOne(tenantId: string, id: string) {
    const item = await this.prisma.purchaseRequest.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        workOrder: true,
        vehicle: true,
        lines: {
          include: {
            material: true,
            purchaseOrderLinks: {
              include: {
                purchaseOrderLine: {
                  include: {
                    purchaseOrder: {
                      select: {
                        id: true,
                        internalNumber: true,
                        status: true,
                        supplierId: true,
                      },
                    },
                  },
                },
              },
            },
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
      },
    });
    if (!item) {
      throw new NotFoundException('Purchase request not found');
    }
    return item;
  }

  async create(tenantId: string, dto: CreatePurchaseRequestDto) {
    if (!dto.lines?.length) {
      throw new BadRequestException('At least one line is required');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.ensureLinksExist(tx, tenantId, dto.workOrderId, dto.vehicleId);
      await this.assertWorkOrderLinkable(tx, tenantId, dto.workOrderId?.trim());
      for (const line of dto.lines) {
        await this.assertWorkOrderLinkable(
          tx,
          tenantId,
          line.workOrderId?.trim(),
        );
      }

      const internalNumber = await this.sequence.next(
        tx,
        tenantId,
        DocumentType.PURCHASE_REQUEST,
      );

      const status =
        (dto.status as PurchaseRequestStatus | undefined) ?? 'DRAFT';
      const request = await tx.purchaseRequest.create({
        data: TenantPrisma.createData(tenantId, {
          internalNumber,
          status,
          workOrderId: dto.workOrderId?.trim() || null,
          vehicleId: dto.vehicleId?.trim() || null,
          notes: dto.notes?.trim() || null,
          requestedAt: status === 'REQUESTED' ? new Date() : null,
        }),
      });

      await tx.purchaseRequestLine.createMany({
        data: dto.lines.map((line) => ({
          ...TenantPrisma.createData(tenantId, {
            purchaseRequestId: request.id,
            workOrderId: line.workOrderId?.trim() || request.workOrderId,
            vehicleId: line.vehicleId?.trim() || request.vehicleId,
            materialId: line.materialId?.trim() || null,
            description: line.description.trim(),
            estimatedReference: line.estimatedReference?.trim() || null,
            quantity: requireDecimal(line.quantity, 'quantity'),
            notes: line.notes?.trim() || null,
            status,
          }),
        })),
      });

      await this.syncRequestStatuses(tx, tenantId, request.id);
      return this.getOneWithTx(tx, tenantId, request.id);
    });
  }

  async update(tenantId: string, id: string, dto: UpdatePurchaseRequestDto) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.purchaseRequest.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
      });
      if (!current) {
        throw new NotFoundException('Purchase request not found');
      }

      const nextStatus =
        (dto.status as PurchaseRequestStatus | undefined) ?? current.status;

      await this.ensureLinksExist(
        tx,
        tenantId,
        dto.workOrderId === undefined
          ? current.workOrderId
          : dto.workOrderId || undefined,
        dto.vehicleId === undefined
          ? current.vehicleId
          : dto.vehicleId || undefined,
      );

      // Solo se bloquea vincular a una OT facturada: si la OT no cambia, el
      // update de una solicitud ya vinculada sigue funcionando.
      const nextWorkOrderId = dto.workOrderId?.trim();
      if (
        dto.workOrderId !== undefined &&
        nextWorkOrderId !== current.workOrderId
      ) {
        await this.assertWorkOrderLinkable(tx, tenantId, nextWorkOrderId);
      }
      for (const line of dto.lines ?? []) {
        const lineWorkOrderId = line.workOrderId?.trim();
        if (line.id) {
          if (!lineWorkOrderId) continue;
          const currentLine = await tx.purchaseRequestLine.findFirst({
            where: TenantPrisma.where(tenantId, {
              id: line.id,
              purchaseRequestId: id,
            }),
            select: { workOrderId: true },
          });
          if (currentLine && currentLine.workOrderId === lineWorkOrderId)
            continue;
          await this.assertWorkOrderLinkable(tx, tenantId, lineWorkOrderId);
        } else {
          await this.assertWorkOrderLinkable(
            tx,
            tenantId,
            lineWorkOrderId ||
              nextWorkOrderId ||
              current.workOrderId ||
              undefined,
          );
        }
      }

      await tx.purchaseRequest.update({
        where: { id },
        data: {
          ...(dto.workOrderId !== undefined
            ? { workOrderId: dto.workOrderId?.trim() || null }
            : {}),
          ...(dto.vehicleId !== undefined
            ? { vehicleId: dto.vehicleId?.trim() || null }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          ...(dto.status !== undefined ? { status: nextStatus } : {}),
          ...(dto.status === PurchaseRequestStatusDto.REQUESTED
            ? { requestedAt: current.requestedAt ?? new Date() }
            : {}),
        },
      });

      if (dto.lines?.length) {
        for (const line of dto.lines) {
          if (line.id) {
            const result = await tx.purchaseRequestLine.updateMany({
              where: TenantPrisma.where(tenantId, {
                id: line.id,
                purchaseRequestId: id,
              }),
              data: {
                ...(line.description !== undefined
                  ? { description: line.description.trim() }
                  : {}),
                ...(line.estimatedReference !== undefined
                  ? {
                      estimatedReference:
                        line.estimatedReference?.trim() || null,
                    }
                  : {}),
                ...(line.materialId !== undefined
                  ? { materialId: line.materialId?.trim() || null }
                  : {}),
                ...(line.workOrderId !== undefined
                  ? { workOrderId: line.workOrderId?.trim() || null }
                  : {}),
                ...(line.vehicleId !== undefined
                  ? { vehicleId: line.vehicleId?.trim() || null }
                  : {}),
                ...(line.quantity !== undefined
                  ? { quantity: requireDecimal(line.quantity, 'quantity') }
                  : {}),
                ...(line.notes !== undefined
                  ? { notes: line.notes?.trim() || null }
                  : {}),
                ...(line.status !== undefined
                  ? { status: line.status as PurchaseRequestStatus }
                  : {}),
              },
            });

            if (result.count === 0) {
              throw new NotFoundException(
                `Purchase request line ${line.id} not found`,
              );
            }
            continue;
          }

          if (!line.description || !line.quantity) {
            throw new BadRequestException(
              'New lines require description and quantity',
            );
          }

          await tx.purchaseRequestLine.create({
            data: TenantPrisma.createData(tenantId, {
              purchaseRequestId: id,
              workOrderId:
                line.workOrderId?.trim() ||
                dto.workOrderId?.trim() ||
                current.workOrderId,
              vehicleId:
                line.vehicleId?.trim() ||
                dto.vehicleId?.trim() ||
                current.vehicleId,
              materialId: line.materialId?.trim() || null,
              description: line.description.trim(),
              estimatedReference: line.estimatedReference?.trim() || null,
              quantity: requireDecimal(line.quantity, 'quantity'),
              notes: line.notes?.trim() || null,
              status:
                (line.status as PurchaseRequestStatus | undefined) ??
                nextStatus,
            }),
          });
        }
      }

      await this.syncRequestStatuses(tx, tenantId, id);
      return this.getOneWithTx(tx, tenantId, id);
    });
  }

  async remove(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const request = await tx.purchaseRequest.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: {
          lines: {
            include: {
              purchaseOrderLinks: {
                select: { id: true },
              },
              purchaseOrderLines: {
                select: { id: true },
              },
              goodsReceiptLines: {
                select: { id: true },
              },
              supplierInvoiceLines: {
                select: { id: true },
              },
            },
          },
        },
      });
      if (!request) {
        throw new NotFoundException('Purchase request not found');
      }
      if (request.status !== 'DRAFT') {
        throw new BadRequestException(
          'Solo se pueden eliminar solicitudes en borrador',
        );
      }

      for (const line of request.lines) {
        if (
          line.orderedQuantity.greaterThan(new Prisma.Decimal(0)) ||
          line.receivedQuantity.greaterThan(new Prisma.Decimal(0))
        ) {
          throw new BadRequestException(
            'La solicitud ya tiene cantidades pedidas o recibidas',
          );
        }
        if (
          line.purchaseOrderLinks.length > 0 ||
          line.purchaseOrderLines.length > 0 ||
          line.goodsReceiptLines.length > 0 ||
          line.supplierInvoiceLines.length > 0
        ) {
          throw new BadRequestException(
            'La solicitud está vinculada a pedidos, albaranes o facturas',
          );
        }
      }

      await tx.purchaseRequest.delete({ where: { id } });
      return { id, deleted: true };
    });
  }

  async convertToPurchaseOrder(
    tenantId: string,
    id: string,
    dto: ConvertPurchaseRequestDto,
  ) {
    if (!dto.lines?.length) {
      throw new BadRequestException('At least one conversion line is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const request = await tx.purchaseRequest.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: {
          lines: true,
        },
      });

      if (!request) {
        throw new NotFoundException('Purchase request not found');
      }

      const lineMap = new Map(request.lines.map((line) => [line.id, line]));
      const defaultSupplierId = dto.supplierId?.trim() || null;

      const requestedSupplierIds = Array.from(
        new Set(
          dto.lines
            .map((line) => line.supplierId?.trim() || defaultSupplierId)
            .filter((value): value is string => Boolean(value)),
        ),
      );
      for (const supplierId of requestedSupplierIds) {
        await this.ensureSupplier(tx, tenantId, supplierId);
      }

      const existingOrderId = dto.purchaseOrderId?.trim() || null;
      const existingOrder = existingOrderId
        ? await tx.purchaseOrder.findFirst({
            where: TenantPrisma.where(tenantId, { id: existingOrderId }),
          })
        : null;
      if (existingOrderId && !existingOrder) {
        throw new NotFoundException('Purchase order not found');
      }
      if (existingOrder && existingOrder.status !== 'DRAFT') {
        throw new BadRequestException(
          'Only draft purchase orders can receive converted lines',
        );
      }

      const orderByGroup = new Map<string, string>();
      const createdOrderIds: string[] = [];
      const getGroupKey = (supplierId: string | null) =>
        supplierId ? `SUPPLIER:${supplierId}` : 'SUPPLIER:NULL';

      const resolveOrderId = async (supplierId: string | null) => {
        const groupKey = getGroupKey(supplierId);
        const existing = orderByGroup.get(groupKey);
        if (existing) return existing;

        if (existingOrder) {
          if (orderByGroup.size > 0) {
            throw new BadRequestException(
              'purchaseOrderId cannot be combined with multiple supplier groups',
            );
          }
          if (
            existingOrder.supplierId &&
            supplierId &&
            existingOrder.supplierId !== supplierId
          ) {
            throw new BadRequestException(
              'Provided supplierId does not match existing purchase order supplier',
            );
          }
          if (!existingOrder.supplierId && supplierId) {
            await tx.purchaseOrder.update({
              where: { id: existingOrder.id },
              data: { supplierId },
            });
          }
          orderByGroup.set(groupKey, existingOrder.id);
          return existingOrder.id;
        }

        const internalNumber = await this.sequence.next(
          tx,
          tenantId,
          DocumentType.PURCHASE_ORDER,
        );

        const createdOrder = await tx.purchaseOrder.create({
          data: TenantPrisma.createData(tenantId, {
            internalNumber,
            poNumber: internalNumber,
            supplierId,
            workOrderId: request.workOrderId,
            vehicleId: request.vehicleId,
            notes: dto.notes?.trim() || request.notes,
            status:
              dto.confirmPurchaseOrder && supplierId ? 'CONFIRMED' : 'DRAFT',
            confirmedAt:
              dto.confirmPurchaseOrder && supplierId ? new Date() : null,
          }),
        });

        orderByGroup.set(groupKey, createdOrder.id);
        createdOrderIds.push(createdOrder.id);
        return createdOrder.id;
      };

      const affectedLineIds: string[] = [];
      for (const conversion of dto.lines) {
        const requestLine = lineMap.get(conversion.purchaseRequestLineId);
        if (!requestLine) {
          throw new NotFoundException(
            `Purchase request line ${conversion.purchaseRequestLineId} not found`,
          );
        }

        if (requestLine.status === 'CANCELLED') {
          throw new BadRequestException(
            `Purchase request line ${requestLine.id} is cancelled`,
          );
        }

        const convertedQty = requireDecimal(conversion.quantity, 'quantity');
        if (convertedQty.lessThanOrEqualTo(new Prisma.Decimal(0))) {
          throw new BadRequestException('quantity must be greater than zero');
        }

        const remaining = requestLine.quantity.minus(
          requestLine.orderedQuantity,
        );
        if (convertedQty.greaterThan(remaining)) {
          throw new BadRequestException(
            `Line ${requestLine.id} exceeds remaining quantity (${remaining.toString()})`,
          );
        }

        const materialId =
          conversion.materialId?.trim() || requestLine.materialId;
        if (materialId) {
          await this.ensureMaterial(tx, tenantId, materialId);
        }

        const supplierId =
          conversion.supplierId?.trim() || defaultSupplierId || null;
        const purchaseOrderId = await resolveOrderId(supplierId);

        const poLine = await tx.purchaseOrderLine.create({
          data: TenantPrisma.createData(tenantId, {
            purchaseOrderId,
            workOrderId: requestLine.workOrderId || request.workOrderId,
            vehicleId: requestLine.vehicleId || request.vehicleId,
            materialId,
            purchaseRequestLineId: requestLine.id,
            quantity: convertedQty,
            unitCost: toDecimal(conversion.unitCost),
            supplierReferenceSnapshot:
              conversion.supplierReferenceSnapshot?.trim() || null,
            oemReferenceSnapshot:
              conversion.oemReferenceSnapshot?.trim() || null,
            estimatedReferenceSnapshot: requestLine.estimatedReference,
            nameSnapshot:
              conversion.nameSnapshot?.trim() || requestLine.description,
          }),
        });

        await tx.purchaseRequestLineOrderLink.create({
          data: TenantPrisma.createData(tenantId, {
            purchaseRequestLineId: requestLine.id,
            purchaseOrderLineId: poLine.id,
            quantity: convertedQty,
          }),
        });

        await tx.purchaseRequestLine.update({
          where: { id: requestLine.id },
          data: {
            orderedQuantity: requestLine.orderedQuantity.plus(convertedQty),
          },
        });
        affectedLineIds.push(requestLine.id);
      }

      await this.syncRequestStatuses(tx, tenantId, id);
      const targetOrderIds = existingOrder
        ? [existingOrder.id]
        : createdOrderIds;
      for (const purchaseOrderId of targetOrderIds) {
        await this.syncPurchaseOrderStatus(tx, tenantId, purchaseOrderId);
      }

      const purchaseOrders = await tx.purchaseOrder.findMany({
        where: TenantPrisma.where(tenantId, {
          id: { in: targetOrderIds },
        }),
        include: { lines: true, supplier: true },
        orderBy: { createdAt: 'asc' },
      });

      return {
        purchaseRequest: await this.getOneWithTx(tx, tenantId, id),
        purchaseOrder: purchaseOrders[0] ?? null,
        purchaseOrders,
        convertedLineIds: affectedLineIds,
      };
    });
  }

  async syncRequestStatuses(
    tx: Prisma.TransactionClient,
    tenantId: string,
    purchaseRequestId: string,
  ) {
    const lines = await tx.purchaseRequestLine.findMany({
      where: TenantPrisma.where(tenantId, { purchaseRequestId }),
    });

    for (const line of lines) {
      const status = this.resolveRequestLineStatus(
        line.status,
        line.quantity,
        line.orderedQuantity,
        line.receivedQuantity,
      );
      if (status !== line.status) {
        await tx.purchaseRequestLine.update({
          where: { id: line.id },
          data: { status },
        });
      }
    }

    const refreshed = await tx.purchaseRequestLine.findMany({
      where: TenantPrisma.where(tenantId, { purchaseRequestId }),
      select: { status: true },
    });

    const parent = await tx.purchaseRequest.findFirst({
      where: TenantPrisma.where(tenantId, { id: purchaseRequestId }),
      select: { status: true },
    });

    if (!parent) return;
    const next = this.resolveRequestStatus(
      parent.status,
      refreshed.map((item) => item.status),
    );
    if (next !== parent.status) {
      await tx.purchaseRequest.update({
        where: { id: purchaseRequestId },
        data: {
          status: next,
          ...(next === 'REQUESTED' ? { requestedAt: new Date() } : {}),
        },
      });
    }
  }

  async syncPurchaseOrderStatus(
    tx: Prisma.TransactionClient,
    tenantId: string,
    purchaseOrderId: string,
  ) {
    const purchaseOrder = await tx.purchaseOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: purchaseOrderId }),
      include: {
        lines: {
          select: { quantity: true, receivedQuantity: true },
        },
      },
    });
    if (!purchaseOrder) return;
    if (purchaseOrder.status === 'CANCELLED') return;

    const lines = purchaseOrder.lines;
    if (lines.length === 0) return;

    const allReceived = lines.every((line) =>
      line.receivedQuantity.greaterThanOrEqualTo(line.quantity),
    );
    const anyReceived = lines.some((line) =>
      line.receivedQuantity.greaterThan(new Prisma.Decimal(0)),
    );

    let next = purchaseOrder.status;
    if (allReceived) next = 'RECEIVED';
    else if (anyReceived) next = 'PARTIALLY_RECEIVED';

    if (next !== purchaseOrder.status) {
      await tx.purchaseOrder.update({
        where: { id: purchaseOrderId },
        data: { status: next },
      });
    }
  }

  private resolveRequestLineStatus(
    current: PurchaseRequestStatus,
    quantity: Prisma.Decimal,
    ordered: Prisma.Decimal,
    received: Prisma.Decimal,
  ): PurchaseRequestStatus {
    if (current === 'CANCELLED') return 'CANCELLED';
    if (received.greaterThanOrEqualTo(quantity)) return 'RECEIVED';
    if (received.greaterThan(new Prisma.Decimal(0)))
      return 'PARTIALLY_RECEIVED';
    if (ordered.greaterThanOrEqualTo(quantity)) return 'ORDERED';
    if (ordered.greaterThan(new Prisma.Decimal(0))) return 'PARTIALLY_ORDERED';
    return current === 'REQUESTED' ? 'REQUESTED' : 'DRAFT';
  }

  private resolveRequestStatus(
    current: PurchaseRequestStatus,
    lineStatuses: PurchaseRequestStatus[],
  ): PurchaseRequestStatus {
    if (lineStatuses.length === 0) return current;
    const active = lineStatuses.filter((status) => status !== 'CANCELLED');
    if (active.length === 0) return 'CANCELLED';
    if (active.every((status) => status === 'RECEIVED')) return 'RECEIVED';
    if (
      active.some(
        (status) => status === 'RECEIVED' || status === 'PARTIALLY_RECEIVED',
      )
    ) {
      return 'PARTIALLY_RECEIVED';
    }
    if (active.every((status) => status === 'ORDERED')) return 'ORDERED';
    if (
      active.some(
        (status) => status === 'ORDERED' || status === 'PARTIALLY_ORDERED',
      )
    ) {
      return 'PARTIALLY_ORDERED';
    }
    return current === 'REQUESTED' ? 'REQUESTED' : 'DRAFT';
  }

  private async ensureLinksExist(
    tx: Prisma.TransactionClient,
    tenantId: string,
    workOrderId?: string,
    vehicleId?: string,
  ) {
    if (workOrderId) {
      const exists = await tx.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id: workOrderId }),
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Work order not found');
    }
    if (vehicleId) {
      const exists = await tx.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: vehicleId }),
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Vehicle not found');
    }
  }

  /** Verifica que la OT es del tenant y no está facturada antes de vincularla. */
  private async assertWorkOrderLinkable(
    tx: Prisma.TransactionClient,
    tenantId: string,
    workOrderId?: string,
  ) {
    if (!workOrderId) return;
    const workOrder = await tx.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true, invoicedAt: true },
    });
    if (!workOrder) throw new NotFoundException('Work order not found');
    if (workOrder.invoicedAt) {
      throw new ConflictException(WORK_ORDER_INVOICED_MESSAGE);
    }
  }

  private async ensureMaterial(
    tx: Prisma.TransactionClient,
    tenantId: string,
    materialId: string,
  ) {
    const exists = await tx.material.findFirst({
      where: TenantPrisma.where(tenantId, { id: materialId }),
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Material not found');
  }

  private async ensureSupplier(
    tx: Prisma.TransactionClient,
    tenantId: string,
    supplierId: string,
  ) {
    const exists = await tx.supplier.findFirst({
      where: TenantPrisma.where(tenantId, { id: supplierId }),
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Supplier not found');
  }

  private getOneWithTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
  ) {
    return tx.purchaseRequest.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        workOrder: true,
        vehicle: true,
        lines: {
          include: {
            material: true,
            purchaseOrderLinks: {
              include: {
                purchaseOrderLine: {
                  include: {
                    purchaseOrder: {
                      select: {
                        id: true,
                        internalNumber: true,
                        status: true,
                        supplierId: true,
                      },
                    },
                  },
                },
              },
            },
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
      },
    });
  }
}
