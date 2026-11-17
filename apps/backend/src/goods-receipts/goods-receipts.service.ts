import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DocumentType,
  Prisma,
  WorkOrderStatus,
  WorkOrderStatusChangeSource,
} from '@prisma/client';
import { WorkOrderStatusService } from '../work-orders/work-order-status.service';
import { requireDecimal, toDecimal } from '../common/utils/decimal.util';
import { calculateWeightedAverageCost } from '../inventory/lib/inventory-stock.util';
import {
  normalizeInventoryName,
  normalizeInventoryText,
} from '../inventory/lib/inventory-normalization.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  collectLinkedPurchaseRequestLineIds,
  propagateMaterialIdToLinkedLines,
} from '../procurement/lib/procurement-material-linking.util';
import { DocumentSequenceService } from '../procurement/document-sequence.service';
import { PurchaseOrdersService } from '../purchase-orders/purchase-orders.service';
import { PurchaseRequestsService } from '../purchase-requests/purchase-requests.service';
import { CreateGoodsReceiptDto } from './dto/create-goods-receipt.dto';
import { UpdateGoodsReceiptDto } from './dto/update-goods-receipt.dto';

@Injectable()
export class GoodsReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: DocumentSequenceService,
    private readonly purchaseOrdersService: PurchaseOrdersService,
    private readonly purchaseRequestsService: PurchaseRequestsService,
    private readonly workOrderStatus: WorkOrderStatusService,
  ) {}

  list(tenantId: string) {
    return this.prisma.goodsReceipt.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        supplier: true,
        purchaseOrder: true,
        workOrder: { select: { id: true, status: true } },
        vehicle: {
          select: { id: true, plate: true, brand: true, model: true },
        },
        lines: {
          include: {
            material: true,
            purchaseOrderLine: {
              select: {
                id: true,
                purchaseOrderId: true,
                purchaseRequestLineId: true,
              },
            },
            purchaseRequestLine: {
              select: { id: true, purchaseRequestId: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { receivedAt: 'desc' },
    });
  }

  async getOne(tenantId: string, id: string) {
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        purchaseOrder: true,
        workOrder: true,
        vehicle: true,
        lines: {
          include: {
            material: true,
            purchaseOrderLine: {
              include: {
                purchaseOrder: {
                  select: {
                    id: true,
                    internalNumber: true,
                  },
                },
              },
            },
            purchaseRequestLine: {
              include: {
                purchaseRequest: {
                  select: {
                    id: true,
                    internalNumber: true,
                  },
                },
              },
            },
            inventoryMovement: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        supplierInvoiceLinks: {
          include: {
            supplierInvoice: {
              select: {
                id: true,
                internalNumber: true,
                invoiceNumber: true,
                reconciliationStatus: true,
              },
            },
          },
        },
      },
    });
    if (!receipt) {
      throw new NotFoundException('Goods receipt not found');
    }
    return receipt;
  }

  async create(tenantId: string, dto: CreateGoodsReceiptDto) {
    if (!dto.lines.length) {
      throw new BadRequestException(
        'At least one goods receipt line is required',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const purchaseOrder = dto.purchaseOrderId
        ? await tx.purchaseOrder.findFirst({
            where: TenantPrisma.where(tenantId, { id: dto.purchaseOrderId }),
            include: { lines: true },
          })
        : null;
      if (dto.purchaseOrderId && !purchaseOrder) {
        throw new NotFoundException('Purchase order not found');
      }

      const supplierId =
        dto.supplierId?.trim() || purchaseOrder?.supplierId || null;
      if (!supplierId) {
        throw new BadRequestException(
          'supplierId is required (or provide purchaseOrderId with supplier)',
        );
      }

      const supplier = await tx.supplier.findFirst({
        where: TenantPrisma.where(tenantId, { id: supplierId }),
        select: { id: true },
      });
      if (!supplier) {
        throw new NotFoundException('Supplier not found');
      }

      if (
        purchaseOrder?.supplierId &&
        purchaseOrder.supplierId !== supplierId
      ) {
        throw new BadRequestException(
          'Purchase order supplier does not match goods receipt supplier',
        );
      }

      if (dto.workOrderId) {
        const workOrder = await tx.workOrder.findFirst({
          where: TenantPrisma.where(tenantId, { id: dto.workOrderId }),
          select: { id: true },
        });
        if (!workOrder) throw new NotFoundException('Work order not found');
      }

      if (dto.vehicleId) {
        const vehicle = await tx.vehicle.findFirst({
          where: TenantPrisma.where(tenantId, { id: dto.vehicleId }),
          select: { id: true },
        });
        if (!vehicle) throw new NotFoundException('Vehicle not found');
      }

      const internalNumber =
        dto.internalNumber?.trim() ||
        (await this.sequence.next(tx, tenantId, DocumentType.GOODS_RECEIPT));

      const receipt = await tx.goodsReceipt.create({
        data: TenantPrisma.createData(tenantId, {
          supplierId,
          purchaseOrderId: dto.purchaseOrderId?.trim() || null,
          workOrderId:
            dto.workOrderId?.trim() || purchaseOrder?.workOrderId || null,
          vehicleId: dto.vehicleId?.trim() || purchaseOrder?.vehicleId || null,
          internalNumber,
          receiptNumber: dto.receiptNumber?.trim() || internalNumber,
          supplierDeliveryNoteNumber:
            dto.supplierDeliveryNoteNumber?.trim() || null,
          notes: dto.notes?.trim() || null,
          receivedAt: new Date(dto.receivedAt),
        }),
      });

      const lineMap = new Map(
        (purchaseOrder?.lines ?? []).map((line) => [line.id, line]),
      );
      for (const line of dto.lines) {
        const quantity = requireDecimal(line.quantity, 'quantity');
        const unitCost = requireDecimal(line.unitCost, 'unitCost');
        if (quantity.lessThanOrEqualTo(new Prisma.Decimal(0))) {
          throw new BadRequestException('quantity must be greater than zero');
        }
        if (unitCost.lessThan(new Prisma.Decimal(0))) {
          throw new BadRequestException('unitCost cannot be negative');
        }

        const poLine = line.purchaseOrderLineId
          ? await tx.purchaseOrderLine.findFirst({
              where: TenantPrisma.where(tenantId, {
                id: line.purchaseOrderLineId,
                purchaseOrderId: purchaseOrder?.id,
              }),
            })
          : null;
        if (line.purchaseOrderLineId && !poLine) {
          throw new NotFoundException('Purchase order line not found');
        }

        const requestLineId =
          line.purchaseRequestLineId?.trim() ||
          poLine?.purchaseRequestLineId ||
          null;
        if (requestLineId) {
          const requestLine = await tx.purchaseRequestLine.findFirst({
            where: TenantPrisma.where(tenantId, { id: requestLineId }),
            select: { id: true },
          });
          if (!requestLine) {
            throw new NotFoundException('Purchase request line not found');
          }
        }

        let materialId = line.materialId?.trim() || poLine?.materialId || null;
        if (!materialId) {
          materialId = await this.autoCreateMaterialFromLine(
            tx,
            tenantId,
            line,
          );
        } else {
          await this.ensureMaterial(tx, tenantId, materialId);
          await this.ensureInventoryItem(tx, tenantId, materialId);
        }

        const supplierDiscountPercent = toDecimal(line.supplierDiscountPercent);
        const supplierTaxPercent = toDecimal(line.supplierTaxPercent);
        const discountFactor = new Prisma.Decimal(1).minus(
          (supplierDiscountPercent ?? new Prisma.Decimal(0)).div(
            new Prisma.Decimal(100),
          ),
        );
        const unitCostNet = unitCost.mul(discountFactor);
        const totalNet = unitCostNet.mul(quantity);

        const createdLine = await tx.goodsReceiptLine.create({
          data: TenantPrisma.createData(tenantId, {
            goodsReceiptId: receipt.id,
            purchaseOrderLineId: poLine?.id || null,
            purchaseRequestLineId: requestLineId,
            workOrderId:
              line.workOrderId?.trim() ||
              poLine?.workOrderId ||
              receipt.workOrderId,
            vehicleId:
              line.vehicleId?.trim() || poLine?.vehicleId || receipt.vehicleId,
            materialId,
            quantity,
            unitCost,
            supplierDiscountPercent,
            supplierTaxPercent,
            unitCostNet,
            totalNet,
            supplierReferenceSnapshot:
              line.supplierReferenceSnapshot?.trim() ||
              poLine?.supplierReferenceSnapshot ||
              null,
            oemReferenceSnapshot:
              line.oemReferenceSnapshot?.trim() ||
              poLine?.oemReferenceSnapshot ||
              null,
            nameSnapshot: line.nameSnapshot.trim(),
            isUnexpected: line.isUnexpected ?? !poLine,
          }),
        });

        await propagateMaterialIdToLinkedLines(tx, tenantId, materialId, {
          purchaseRequestLineId: requestLineId,
          purchaseOrderLineId: poLine?.id || null,
          goodsReceiptLineId: createdLine.id,
        });
      }

      const shouldConfirm = dto.confirm !== false;
      if (shouldConfirm) {
        await this.confirmTx(tx, tenantId, receipt.id);
      }

      return this.getOneWithTx(tx, tenantId, receipt.id);
    });
  }

  async update(tenantId: string, id: string, dto: UpdateGoodsReceiptDto) {
    return this.prisma.$transaction(async (tx) => {
      const receipt = await tx.goodsReceipt.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: {
          lines: true,
          supplierInvoiceLinks: { select: { id: true } },
        },
      });
      if (!receipt) throw new NotFoundException('Goods receipt not found');

      const lineIds = receipt.lines.map((line) => line.id);
      const linkedInvoiceLineCount =
        lineIds.length > 0
          ? await tx.supplierInvoiceLine.count({
              where: TenantPrisma.where(tenantId, {
                goodsReceiptLineId: { in: lineIds },
              }),
            })
          : 0;

      const hasStockMovements = receipt.lines.some((line) =>
        Boolean(line.inventoryMovementId),
      );
      const hasInvoiceLinks =
        receipt.supplierInvoiceLinks.length > 0 || linkedInvoiceLineCount > 0;
      const hasOperationalImpact = hasStockMovements || hasInvoiceLinks;

      const normalizedPurchaseOrderId =
        dto.purchaseOrderId !== undefined
          ? dto.purchaseOrderId?.trim() || null
          : undefined;
      const normalizedSupplierId =
        dto.supplierId !== undefined
          ? dto.supplierId?.trim() || null
          : undefined;
      const normalizedWorkOrderId =
        dto.workOrderId !== undefined
          ? dto.workOrderId?.trim() || null
          : undefined;
      const normalizedVehicleId =
        dto.vehicleId !== undefined ? dto.vehicleId?.trim() || null : undefined;

      const purchaseOrder = normalizedPurchaseOrderId
        ? await tx.purchaseOrder.findFirst({
            where: TenantPrisma.where(tenantId, {
              id: normalizedPurchaseOrderId,
            }),
            include: { lines: true },
          })
        : null;
      if (normalizedPurchaseOrderId && !purchaseOrder) {
        throw new NotFoundException('Purchase order not found');
      }

      const nextSupplierId =
        normalizedSupplierId !== undefined
          ? normalizedSupplierId
          : (purchaseOrder?.supplierId ?? receipt.supplierId ?? null);
      const nextPurchaseOrderId =
        normalizedPurchaseOrderId !== undefined
          ? normalizedPurchaseOrderId
          : receipt.purchaseOrderId;
      const nextWorkOrderId =
        normalizedWorkOrderId !== undefined
          ? normalizedWorkOrderId
          : receipt.workOrderId;
      const nextVehicleId =
        normalizedVehicleId !== undefined
          ? normalizedVehicleId
          : receipt.vehicleId;

      const isSupplierChanging =
        nextSupplierId !== receipt.supplierId &&
        (normalizedSupplierId !== undefined ||
          normalizedPurchaseOrderId !== undefined);
      const isPurchaseOrderChanging =
        normalizedPurchaseOrderId !== undefined &&
        nextPurchaseOrderId !== receipt.purchaseOrderId;
      const isWorkOrderChanging =
        normalizedWorkOrderId !== undefined &&
        nextWorkOrderId !== receipt.workOrderId;
      const isVehicleChanging =
        normalizedVehicleId !== undefined &&
        nextVehicleId !== receipt.vehicleId;

      if (
        hasOperationalImpact &&
        (dto.lines !== undefined ||
          isSupplierChanging ||
          isPurchaseOrderChanging ||
          isWorkOrderChanging ||
          isVehicleChanging)
      ) {
        throw new BadRequestException(
          'This goods receipt has stock/accounting links and only safe header edits are allowed',
        );
      }

      if (!nextSupplierId) {
        throw new BadRequestException(
          'supplierId is required (or provide purchaseOrderId with supplier)',
        );
      }
      const supplier = await tx.supplier.findFirst({
        where: TenantPrisma.where(tenantId, { id: nextSupplierId }),
        select: { id: true },
      });
      if (!supplier) throw new NotFoundException('Supplier not found');
      if (
        purchaseOrder?.supplierId &&
        purchaseOrder.supplierId !== nextSupplierId
      ) {
        throw new BadRequestException(
          'Purchase order supplier does not match goods receipt supplier',
        );
      }

      if (nextWorkOrderId) {
        const workOrder = await tx.workOrder.findFirst({
          where: TenantPrisma.where(tenantId, { id: nextWorkOrderId }),
          select: { id: true },
        });
        if (!workOrder) throw new NotFoundException('Work order not found');
      }
      if (nextVehicleId) {
        const vehicle = await tx.vehicle.findFirst({
          where: TenantPrisma.where(tenantId, { id: nextVehicleId }),
          select: { id: true },
        });
        if (!vehicle) throw new NotFoundException('Vehicle not found');
      }

      await tx.goodsReceipt.update({
        where: { id },
        data: {
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          ...(dto.receivedAt !== undefined
            ? { receivedAt: new Date(dto.receivedAt) }
            : {}),
          ...(dto.supplierDeliveryNoteNumber !== undefined
            ? {
                supplierDeliveryNoteNumber:
                  dto.supplierDeliveryNoteNumber?.trim() || null,
              }
            : {}),
          ...(dto.receiptNumber !== undefined
            ? { receiptNumber: dto.receiptNumber?.trim() || null }
            : {}),
          ...(dto.supplierId !== undefined || dto.purchaseOrderId !== undefined
            ? { supplierId: nextSupplierId }
            : {}),
          ...(dto.purchaseOrderId !== undefined
            ? { purchaseOrderId: nextPurchaseOrderId }
            : {}),
          ...(dto.workOrderId !== undefined
            ? { workOrderId: nextWorkOrderId }
            : {}),
          ...(dto.vehicleId !== undefined ? { vehicleId: nextVehicleId } : {}),
        },
      });

      if (dto.lines) {
        await tx.goodsReceiptLine.deleteMany({
          where: TenantPrisma.where(tenantId, { goodsReceiptId: id }),
        });

        const lineMap = new Map(
          (purchaseOrder?.lines ?? []).map((line) => [line.id, line]),
        );
        for (const line of dto.lines) {
          const quantity = requireDecimal(line.quantity, 'quantity');
          const unitCost = requireDecimal(line.unitCost, 'unitCost');
          if (quantity.lessThanOrEqualTo(new Prisma.Decimal(0))) {
            throw new BadRequestException('quantity must be greater than zero');
          }
          if (unitCost.lessThan(new Prisma.Decimal(0))) {
            throw new BadRequestException('unitCost cannot be negative');
          }

          const poLine = line.purchaseOrderLineId
            ? await tx.purchaseOrderLine.findFirst({
                where: TenantPrisma.where(tenantId, {
                  id: line.purchaseOrderLineId,
                  purchaseOrderId: purchaseOrder?.id,
                }),
              })
            : null;
          if (line.purchaseOrderLineId && !poLine) {
            throw new NotFoundException('Purchase order line not found');
          }

          const requestLineId =
            line.purchaseRequestLineId?.trim() ||
            poLine?.purchaseRequestLineId ||
            null;
          if (requestLineId) {
            const requestLine = await tx.purchaseRequestLine.findFirst({
              where: TenantPrisma.where(tenantId, { id: requestLineId }),
              select: { id: true },
            });
            if (!requestLine)
              throw new NotFoundException('Purchase request line not found');
          }

          let materialId =
            line.materialId?.trim() || poLine?.materialId || null;
          if (!materialId) {
            materialId = await this.autoCreateMaterialFromLine(
              tx,
              tenantId,
              line,
            );
          } else {
            await this.ensureMaterial(tx, tenantId, materialId);
            await this.ensureInventoryItem(tx, tenantId, materialId);
          }

          const supplierDiscountPercent = toDecimal(
            line.supplierDiscountPercent,
          );
          const supplierTaxPercent = toDecimal(line.supplierTaxPercent);
          const discountFactor = new Prisma.Decimal(1).minus(
            (supplierDiscountPercent ?? new Prisma.Decimal(0)).div(
              new Prisma.Decimal(100),
            ),
          );
          const unitCostNet = unitCost.mul(discountFactor);
          const totalNet = unitCostNet.mul(quantity);

          const createdLine = await tx.goodsReceiptLine.create({
            data: TenantPrisma.createData(tenantId, {
              goodsReceiptId: id,
              purchaseOrderLineId: poLine?.id || null,
              purchaseRequestLineId: requestLineId,
              workOrderId:
                line.workOrderId?.trim() ||
                poLine?.workOrderId ||
                receipt.workOrderId,
              vehicleId:
                line.vehicleId?.trim() ||
                poLine?.vehicleId ||
                receipt.vehicleId,
              materialId,
              quantity,
              unitCost,
              supplierDiscountPercent,
              supplierTaxPercent,
              unitCostNet,
              totalNet,
              supplierReferenceSnapshot:
                line.supplierReferenceSnapshot?.trim() ||
                poLine?.supplierReferenceSnapshot ||
                null,
              oemReferenceSnapshot:
                line.oemReferenceSnapshot?.trim() ||
                poLine?.oemReferenceSnapshot ||
                null,
              nameSnapshot: line.nameSnapshot.trim(),
              isUnexpected: line.isUnexpected ?? !poLine,
            }),
          });

          await propagateMaterialIdToLinkedLines(tx, tenantId, materialId, {
            purchaseRequestLineId: requestLineId,
            purchaseOrderLineId: poLine?.id || null,
            goodsReceiptLineId: createdLine.id,
          });

          if (
            line.purchaseOrderLineId &&
            !lineMap.get(line.purchaseOrderLineId)
          ) {
            throw new NotFoundException('Purchase order line not found');
          }
        }
      }

      if (dto.confirm && !hasStockMovements) {
        await this.confirmTx(tx, tenantId, id);
      }

      return this.getOneWithTx(tx, tenantId, id);
    });
  }

  async remove(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const receipt = await tx.goodsReceipt.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: {
          lines: { select: { id: true, inventoryMovementId: true } },
          supplierInvoiceLinks: { select: { id: true } },
        },
      });
      if (!receipt) throw new NotFoundException('Goods receipt not found');

      if (receipt.lines.some((line) => Boolean(line.inventoryMovementId))) {
        throw new BadRequestException(
          'Cannot delete goods receipts that already impacted stock',
        );
      }
      if (receipt.supplierInvoiceLinks.length > 0) {
        throw new BadRequestException(
          'Cannot delete goods receipts linked to supplier invoices',
        );
      }

      const lineIds = receipt.lines.map((line) => line.id);
      const linkedInvoiceLineCount =
        lineIds.length > 0
          ? await tx.supplierInvoiceLine.count({
              where: TenantPrisma.where(tenantId, {
                goodsReceiptLineId: { in: lineIds },
              }),
            })
          : 0;
      if (linkedInvoiceLineCount > 0) {
        throw new BadRequestException(
          'Cannot delete goods receipts linked to invoice lines',
        );
      }

      await tx.goodsReceipt.delete({ where: { id } });
      return { id, deleted: true };
    });
  }

  async confirm(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.confirmTx(tx, tenantId, id);
      return this.getOneWithTx(tx, tenantId, id);
    });
  }

  async confirmTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    receiptId: string,
  ) {
    const receipt = await tx.goodsReceipt.findFirst({
      where: TenantPrisma.where(tenantId, { id: receiptId }),
      include: {
        lines: true,
      },
    });
    if (!receipt) {
      throw new NotFoundException('Goods receipt not found');
    }

    const touchedRequestIds = new Set<string>();
    const touchedWorkOrderIds = new Set<string>();
    for (const line of receipt.lines) {
      if (line.inventoryMovementId) {
        continue;
      }

      if (!line.materialId) {
        throw new BadRequestException(
          `Line ${line.id} has no materialId and cannot update stock`,
        );
      }

      const inventoryItem = await tx.inventoryItem.findFirst({
        where: TenantPrisma.where(tenantId, { materialId: line.materialId }),
      });
      if (!inventoryItem) {
        throw new NotFoundException(
          `Inventory item not found for material ${line.materialId}`,
        );
      }

      const nextOnHand = inventoryItem.onHand.plus(line.quantity);
      const averageCost = calculateWeightedAverageCost({
        currentOnHand: inventoryItem.onHand,
        currentAverageCost: inventoryItem.averageCost,
        inboundQuantity: line.quantity,
        inboundUnitCost: line.unitCostNet,
      });

      await tx.inventoryItem.update({
        where: { id: inventoryItem.id },
        data: {
          onHand: nextOnHand,
          lastCost: line.unitCostNet,
          averageCost,
        },
      });

      if (receipt.supplierId && line.materialId) {
        const existingLink = await tx.supplierProduct.findFirst({
          where: TenantPrisma.where(tenantId, {
            supplierId: receipt.supplierId,
            materialId: line.materialId,
          }),
          select: { id: true },
        });
        if (existingLink) {
          await tx.supplierProduct.update({
            where: { id: existingLink.id },
            data: {
              lastCost: line.unitCostNet,
              lastDiscountPercent: line.supplierDiscountPercent,
              ...(line.supplierReferenceSnapshot
                ? { supplierReference: line.supplierReferenceSnapshot }
                : {}),
            },
          });
        } else {
          await tx.supplierProduct.create({
            data: TenantPrisma.createData(tenantId, {
              supplierId: receipt.supplierId,
              materialId: line.materialId,
              lastCost: line.unitCostNet,
              lastDiscountPercent: line.supplierDiscountPercent,
              supplierReference: line.supplierReferenceSnapshot ?? undefined,
              preferred: true,
            }),
          });
          await tx.supplierProduct.updateMany({
            where: TenantPrisma.where(tenantId, {
              materialId: line.materialId,
              supplierId: { not: receipt.supplierId },
              preferred: true,
            }),
            data: { preferred: false },
          });
        }
      }

      const movement = await tx.inventoryMovement.create({
        data: TenantPrisma.createData(tenantId, {
          materialId: line.materialId,
          inventoryItemId: inventoryItem.id,
          reason: 'PURCHASE_IN',
          deltaOnHand: line.quantity,
          deltaReserved: new Prisma.Decimal(0),
          quantity: line.quantity,
          refType: 'GOODS_RECEIPT_LINE',
          refId: line.id,
          unitCostSnapshot: line.unitCostNet,
          note: `Goods receipt ${receipt.internalNumber}`,
        }),
      });

      await tx.goodsReceiptLine.update({
        where: { id: line.id },
        data: { inventoryMovementId: movement.id },
      });

      let poLine: {
        purchaseRequestLineId: string | null;
        id: string;
        receivedQuantity: Prisma.Decimal;
      } | null = null;
      if (line.purchaseOrderLineId) {
        poLine = await tx.purchaseOrderLine.findFirst({
          where: TenantPrisma.where(tenantId, { id: line.purchaseOrderLineId }),
        });
        if (poLine) {
          await tx.purchaseOrderLine.update({
            where: { id: poLine.id },
            data: {
              receivedQuantity: poLine.receivedQuantity.plus(line.quantity),
            },
          });
        }
      }

      for (const requestLineId of collectLinkedPurchaseRequestLineIds(
        line.purchaseRequestLineId,
        poLine?.purchaseRequestLineId,
      )) {
        touchedRequestIds.add(requestLineId);
        await this.incrementRequestLineReceived(
          tx,
          tenantId,
          requestLineId,
          line.quantity,
        );
      }

      if (line.workOrderId) touchedWorkOrderIds.add(line.workOrderId);
      if (receipt.workOrderId) touchedWorkOrderIds.add(receipt.workOrderId);
    }

    if (receipt.purchaseOrderId) {
      await this.purchaseOrdersService.syncStatus(
        tx,
        tenantId,
        receipt.purchaseOrderId,
      );
    }

    if (touchedRequestIds.size > 0) {
      const requestIds = await tx.purchaseRequestLine.findMany({
        where: TenantPrisma.where(tenantId, {
          id: { in: Array.from(touchedRequestIds) },
        }),
        select: { purchaseRequestId: true },
        distinct: ['purchaseRequestId'],
      });
      for (const request of requestIds) {
        await this.purchaseRequestsService.syncRequestStatuses(
          tx,
          tenantId,
          request.purchaseRequestId,
        );
      }
    }

    if (touchedWorkOrderIds.size > 0) {
      const workOrderIds = Array.from(touchedWorkOrderIds);
      await tx.workOrderStagingAssignment.updateMany({
        where: TenantPrisma.where(tenantId, {
          workOrderId: { in: workOrderIds },
          releasedAt: null,
        }),
        data: { needsReview: true },
      });
      await this.syncWorkOrderWaitingParts(tx, tenantId, workOrderIds);
    }
  }

  private async autoCreateMaterialFromLine(
    tx: Prisma.TransactionClient,
    tenantId: string,
    line: CreateGoodsReceiptDto['lines'][number],
  ) {
    const name = normalizeInventoryText(
      line.materialName?.trim() ||
        line.nameSnapshot.trim() ||
        'Material pendiente',
    );
    const brand = normalizeInventoryText(
      line.materialBrand?.trim() || 'PENDING',
    );
    const unit = normalizeInventoryText(line.materialUnit?.trim() || 'unit');

    const material = await tx.material.create({
      data: TenantPrisma.createData(tenantId, {
        name,
        nameNormalized: normalizeInventoryName(name),
        brand,
        unit,
        manufacturerRef: line.oemReferenceSnapshot?.trim() || null,
        pendingNormalization: true,
      }),
    });

    await tx.inventoryItem.create({
      data: TenantPrisma.createData(tenantId, {
        materialId: material.id,
        onHand: 0,
        reserved: 0,
      }),
    });

    return material.id;
  }

  private async ensureMaterial(
    tx: Prisma.TransactionClient,
    tenantId: string,
    materialId: string,
  ) {
    const material = await tx.material.findFirst({
      where: TenantPrisma.where(tenantId, { id: materialId }),
      select: { id: true },
    });
    if (!material) throw new NotFoundException('Material not found');
  }

  private async ensureInventoryItem(
    tx: Prisma.TransactionClient,
    tenantId: string,
    materialId: string,
  ) {
    const inventoryItem = await tx.inventoryItem.findFirst({
      where: TenantPrisma.where(tenantId, { materialId }),
      select: { id: true },
    });
    if (!inventoryItem) {
      await tx.inventoryItem.create({
        data: TenantPrisma.createData(tenantId, {
          materialId,
          onHand: 0,
          reserved: 0,
        }),
      });
    }
  }

  private async incrementRequestLineReceived(
    tx: Prisma.TransactionClient,
    tenantId: string,
    purchaseRequestLineId: string,
    quantity: Prisma.Decimal,
  ) {
    const requestLine = await tx.purchaseRequestLine.findFirst({
      where: TenantPrisma.where(tenantId, { id: purchaseRequestLineId }),
    });
    if (!requestLine) return;
    await tx.purchaseRequestLine.update({
      where: { id: requestLine.id },
      data: {
        receivedQuantity: requestLine.receivedQuantity.plus(quantity),
      },
    });
  }

  private async syncWorkOrderWaitingParts(
    tx: Prisma.TransactionClient,
    tenantId: string,
    workOrderIds: string[],
  ) {
    for (const workOrderId of workOrderIds) {
      const workOrder = await tx.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id: workOrderId }),
        select: { id: true, status: true },
      });
      if (!workOrder || workOrder.status !== WorkOrderStatus.WAITING_PARTS) {
        continue;
      }

      const pendingLines = await tx.purchaseRequestLine.count({
        where: TenantPrisma.where(tenantId, {
          workOrderId,
          status: {
            in: [
              'DRAFT',
              'REQUESTED',
              'PARTIALLY_ORDERED',
              'ORDERED',
              'PARTIALLY_RECEIVED',
            ],
          },
        }),
      });
      if (pendingLines > 0) continue;

      // Todas las piezas pedidas para la OT han llegado: vuelve a estar lista
      // para planificar la reparación.
      await this.workOrderStatus.changeStatus(
        {
          tenantId,
          workOrderId,
          toStatus: WorkOrderStatus.PENDING_REPAIR,
          source: WorkOrderStatusChangeSource.AUTO,
          reason: 'Piezas recibidas',
        },
        tx,
      );
    }
  }

  private getOneWithTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
  ) {
    return tx.goodsReceipt.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        purchaseOrder: true,
        workOrder: true,
        vehicle: true,
        lines: {
          include: {
            material: true,
            purchaseOrderLine: {
              include: {
                purchaseOrder: {
                  select: {
                    id: true,
                    internalNumber: true,
                  },
                },
              },
            },
            purchaseRequestLine: {
              include: {
                purchaseRequest: {
                  select: {
                    id: true,
                    internalNumber: true,
                  },
                },
              },
            },
            inventoryMovement: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }
}
