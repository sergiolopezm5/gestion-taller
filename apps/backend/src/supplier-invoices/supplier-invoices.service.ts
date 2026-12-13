import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DocumentType,
  Prisma,
  SupplierInvoiceReconciliationStatus,
} from '@prisma/client';
import { requireDecimal, toDecimal } from '../common/utils/decimal.util';
import { calculateWeightedAverageCost } from '../inventory/lib/inventory-stock.util';
import {
  normalizeInventoryName,
  normalizeInventoryText,
} from '../inventory/lib/inventory-normalization.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { DocumentSequenceService } from '../procurement/document-sequence.service';
import { propagateMaterialIdToLinkedLines } from '../procurement/lib/procurement-material-linking.util';
import { PurchaseOrdersService } from '../purchase-orders/purchase-orders.service';
import { PurchaseRequestsService } from '../purchase-requests/purchase-requests.service';
import { CreateSupplierInvoiceDto } from './dto/create-supplier-invoice.dto';
import { LinkSupplierInvoiceReceiptsDto } from './dto/link-supplier-invoice-receipts.dto';
import { UpdateSupplierInvoiceDto } from './dto/update-supplier-invoice.dto';

@Injectable()
export class SupplierInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: DocumentSequenceService,
    private readonly purchaseOrdersService: PurchaseOrdersService,
    private readonly purchaseRequestsService: PurchaseRequestsService,
  ) {}

  list(tenantId: string) {
    return this.prisma.supplierInvoice.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        supplier: true,
        workOrder: { select: { id: true, status: true } },
        receipts: {
          include: {
            goodsReceipt: {
              include: { supplier: true, purchaseOrder: true, lines: true },
            },
          },
        },
        lines: {
          include: {
            material: true,
            goodsReceiptLine: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { invoiceDate: 'desc' },
    });
  }

  async getOne(tenantId: string, id: string) {
    const invoice = await this.prisma.supplierInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        workOrder: true,
        receipts: {
          include: {
            goodsReceipt: {
              include: { supplier: true, purchaseOrder: true, lines: true },
            },
          },
        },
        lines: {
          include: {
            material: true,
            goodsReceiptLine: true,
            purchaseOrderLine: true,
            purchaseRequestLine: true,
            inventoryMovement: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!invoice) {
      throw new NotFoundException('Supplier invoice not found');
    }
    return invoice;
  }

  async create(tenantId: string, dto: CreateSupplierInvoiceDto) {
    const supplier = await this.prisma.supplier.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.supplierId }),
      select: { id: true },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    if (dto.workOrderId) {
      const workOrder = await this.prisma.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id: dto.workOrderId }),
        select: { id: true },
      });
      if (!workOrder) throw new NotFoundException('Work order not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const normalizedGoodsReceiptIds = this.normalizeGoodsReceiptIds(
        dto.goodsReceiptIds,
      );
      if (normalizedGoodsReceiptIds !== undefined) {
        await this.ensureGoodsReceiptsBelongToSupplier(
          tx,
          tenantId,
          normalizedGoodsReceiptIds,
          dto.supplierId,
        );
      }

      const internalNumber =
        dto.internalNumber?.trim() ||
        (await this.sequence.next(tx, tenantId, DocumentType.SUPPLIER_INVOICE));
      const invoice = await tx.supplierInvoice.create({
        data: TenantPrisma.createData(tenantId, {
          supplierId: dto.supplierId,
          workOrderId: dto.workOrderId?.trim() || null,
          internalNumber,
          invoiceNumber: dto.invoiceNumber?.trim() || null,
          invoiceDate: new Date(dto.invoiceDate),
          totalNet: toDecimal(dto.totalNet),
          totalTax: toDecimal(dto.totalTax),
          totalGross: toDecimal(dto.totalGross),
          notes: dto.notes?.trim() || null,
          receivedWithoutDeliveryNote: false,
        }),
      });

      let computedTotalNet = new Prisma.Decimal(0);
      let computedTotalTax = new Prisma.Decimal(0);
      let computedTotalGross = new Prisma.Decimal(0);
      if (dto.lines?.length) {
        for (const line of dto.lines) {
          const quantity = requireDecimal(line.quantity, 'quantity');
          const unitCost = requireDecimal(line.unitCost, 'unitCost');
          if (quantity.lessThanOrEqualTo(new Prisma.Decimal(0))) {
            throw new BadRequestException('quantity must be greater than zero');
          }
          if (unitCost.lessThan(new Prisma.Decimal(0))) {
            throw new BadRequestException('unitCost cannot be negative');
          }

          const goodsReceiptLine = line.goodsReceiptLineId
            ? await tx.goodsReceiptLine.findFirst({
                where: TenantPrisma.where(tenantId, {
                  id: line.goodsReceiptLineId,
                }),
                include: { goodsReceipt: true },
              })
            : null;
          if (line.goodsReceiptLineId && !goodsReceiptLine) {
            throw new NotFoundException('Goods receipt line not found');
          }
          if (
            goodsReceiptLine &&
            goodsReceiptLine.goodsReceipt.supplierId &&
            goodsReceiptLine.goodsReceipt.supplierId !== dto.supplierId
          ) {
            throw new BadRequestException(
              'Invoice line goods receipt line belongs to a different supplier',
            );
          }

          const poLine = line.purchaseOrderLineId
            ? await tx.purchaseOrderLine.findFirst({
                where: TenantPrisma.where(tenantId, {
                  id: line.purchaseOrderLineId,
                }),
              })
            : null;
          if (line.purchaseOrderLineId && !poLine) {
            throw new NotFoundException('Purchase order line not found');
          }

          let materialId =
            line.materialId?.trim() ||
            goodsReceiptLine?.materialId ||
            poLine?.materialId ||
            null;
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

          const purchaseRequestLineId =
            line.purchaseRequestLineId?.trim() ||
            poLine?.purchaseRequestLineId ||
            null;
          if (purchaseRequestLineId) {
            const requestLine = await tx.purchaseRequestLine.findFirst({
              where: TenantPrisma.where(tenantId, {
                id: purchaseRequestLineId,
              }),
              select: { id: true },
            });
            if (!requestLine) {
              throw new NotFoundException('Purchase request line not found');
            }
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
          const lineTax = totalNet.mul(
            (supplierTaxPercent ?? new Prisma.Decimal(0)).div(
              new Prisma.Decimal(100),
            ),
          );
          const lineGross = totalNet.plus(lineTax);

          const createdLine = await tx.supplierInvoiceLine.create({
            data: TenantPrisma.createData(tenantId, {
              supplierInvoiceId: invoice.id,
              goodsReceiptLineId: goodsReceiptLine?.id || null,
              purchaseOrderLineId: poLine?.id || null,
              purchaseRequestLineId,
              workOrderId:
                line.workOrderId?.trim() ||
                poLine?.workOrderId ||
                invoice.workOrderId,
              vehicleId: line.vehicleId?.trim() || poLine?.vehicleId || null,
              materialId,
              quantity,
              unitCost,
              supplierDiscountPercent,
              supplierTaxPercent,
              unitCostNet,
              totalNet,
              supplierReferenceSnapshot:
                line.supplierReferenceSnapshot?.trim() || null,
              oemReferenceSnapshot: line.oemReferenceSnapshot?.trim() || null,
              nameSnapshot: line.nameSnapshot.trim(),
            }),
          });

          await propagateMaterialIdToLinkedLines(tx, tenantId, materialId, {
            purchaseRequestLineId,
            purchaseOrderLineId: poLine?.id || null,
            goodsReceiptLineId: goodsReceiptLine?.id || null,
            supplierInvoiceLineId: createdLine.id,
          });

          const shouldApplyStock = Boolean(dto.applyStock) && !goodsReceiptLine;
          if (shouldApplyStock) {
            await this.applyStockFromInvoiceLine(
              tx,
              tenantId,
              invoice,
              createdLine.id,
              materialId,
              quantity,
              unitCostNet,
              purchaseRequestLineId,
              poLine?.id || null,
              supplierDiscountPercent,
              line.supplierReferenceSnapshot?.trim() || null,
            );
          }

          computedTotalNet = computedTotalNet.plus(totalNet);
          computedTotalTax = computedTotalTax.plus(lineTax);
          computedTotalGross = computedTotalGross.plus(lineGross);
        }
      }

      if (dto.lines?.length) {
        await tx.supplierInvoice.update({
          where: { id: invoice.id },
          data: {
            totalNet: computedTotalNet,
            totalTax: computedTotalTax,
            totalGross: computedTotalGross,
          },
        });
      }

      if (normalizedGoodsReceiptIds !== undefined) {
        await this.syncReceiptLinksTx(
          tx,
          tenantId,
          invoice.id,
          normalizedGoodsReceiptIds,
        );
      }

      await this.reconcileTx(tx, tenantId, invoice.id);
      return this.getOneWithTx(tx, tenantId, invoice.id);
    });
  }

  async update(tenantId: string, id: string, dto: UpdateSupplierInvoiceDto) {
    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.supplierInvoice.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: {
          lines: {
            select: {
              id: true,
              inventoryMovementId: true,
              goodsReceiptLineId: true,
            },
          },
          receipts: { select: { id: true } },
        },
      });
      if (!invoice) throw new NotFoundException('Supplier invoice not found');

      const lineIds = invoice.lines.map((line) => line.id);
      const linkedSupplierReturnLineCount =
        lineIds.length > 0
          ? await tx.supplierReturnLine.count({
              where: TenantPrisma.where(tenantId, {
                supplierInvoiceLineId: { in: lineIds },
              }),
            })
          : 0;
      const linkedRectificationLineCount =
        lineIds.length > 0
          ? await tx.supplierRectificationInvoiceLine.count({
              where: TenantPrisma.where(tenantId, {
                supplierInvoiceLineId: { in: lineIds },
              }),
            })
          : 0;

      const hasStockMovements = invoice.lines.some((line) =>
        Boolean(line.inventoryMovementId),
      );
      const hasReceiptLinks =
        invoice.receipts.length > 0 ||
        invoice.lines.some((line) => Boolean(line.goodsReceiptLineId));
      const hasDownstreamLinks =
        linkedSupplierReturnLineCount > 0 || linkedRectificationLineCount > 0;
      const hasOperationalImpact =
        hasStockMovements || hasReceiptLinks || hasDownstreamLinks;

      if (
        hasOperationalImpact &&
        (dto.lines !== undefined ||
          dto.supplierId !== undefined ||
          dto.workOrderId !== undefined)
      ) {
        throw new BadRequestException(
          'This supplier invoice has operational links and only safe header edits are allowed',
        );
      }

      if (dto.supplierId) {
        const supplier = await tx.supplier.findFirst({
          where: TenantPrisma.where(tenantId, { id: dto.supplierId }),
          select: { id: true },
        });
        if (!supplier) throw new NotFoundException('Supplier not found');
      }
      if (dto.workOrderId) {
        const workOrder = await tx.workOrder.findFirst({
          where: TenantPrisma.where(tenantId, { id: dto.workOrderId }),
          select: { id: true },
        });
        if (!workOrder) throw new NotFoundException('Work order not found');
      }

      const normalizedGoodsReceiptIds = this.normalizeGoodsReceiptIds(
        dto.goodsReceiptIds,
      );
      const nextSupplierId = dto.supplierId ?? invoice.supplierId;
      if (normalizedGoodsReceiptIds !== undefined) {
        await this.ensureGoodsReceiptsBelongToSupplier(
          tx,
          tenantId,
          normalizedGoodsReceiptIds,
          nextSupplierId,
        );
      }

      await tx.supplierInvoice.update({
        where: { id },
        data: {
          ...(dto.invoiceNumber !== undefined
            ? { invoiceNumber: dto.invoiceNumber?.trim() || null }
            : {}),
          ...(dto.invoiceDate !== undefined
            ? { invoiceDate: new Date(dto.invoiceDate) }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          ...(dto.totalNet !== undefined
            ? { totalNet: toDecimal(dto.totalNet) }
            : {}),
          ...(dto.totalTax !== undefined
            ? { totalTax: toDecimal(dto.totalTax) }
            : {}),
          ...(dto.totalGross !== undefined
            ? { totalGross: toDecimal(dto.totalGross) }
            : {}),
          ...(!hasOperationalImpact && dto.supplierId !== undefined
            ? { supplierId: dto.supplierId }
            : {}),
          ...(!hasOperationalImpact && dto.workOrderId !== undefined
            ? { workOrderId: dto.workOrderId?.trim() || null }
            : {}),
        },
      });

      if (dto.lines !== undefined) {
        await tx.supplierInvoice.update({
          where: { id },
          data: { receivedWithoutDeliveryNote: false },
        });
        await tx.supplierInvoiceLine.deleteMany({
          where: TenantPrisma.where(tenantId, { supplierInvoiceId: id }),
        });

        let computedTotalNet = new Prisma.Decimal(0);
        let computedTotalTax = new Prisma.Decimal(0);
        let computedTotalGross = new Prisma.Decimal(0);
        if (dto.lines.length > 0) {
          for (const line of dto.lines) {
            const quantity = requireDecimal(line.quantity, 'quantity');
            const unitCost = requireDecimal(line.unitCost, 'unitCost');
            if (quantity.lessThanOrEqualTo(new Prisma.Decimal(0))) {
              throw new BadRequestException(
                'quantity must be greater than zero',
              );
            }
            if (unitCost.lessThan(new Prisma.Decimal(0))) {
              throw new BadRequestException('unitCost cannot be negative');
            }

            const goodsReceiptLine = line.goodsReceiptLineId
              ? await tx.goodsReceiptLine.findFirst({
                  where: TenantPrisma.where(tenantId, {
                    id: line.goodsReceiptLineId,
                  }),
                  include: { goodsReceipt: true },
                })
              : null;
            if (line.goodsReceiptLineId && !goodsReceiptLine) {
              throw new NotFoundException('Goods receipt line not found');
            }
            if (
              goodsReceiptLine &&
              goodsReceiptLine.goodsReceipt.supplierId &&
              goodsReceiptLine.goodsReceipt.supplierId !== nextSupplierId
            ) {
              throw new BadRequestException(
                'Invoice line goods receipt line belongs to a different supplier',
              );
            }

            const poLine = line.purchaseOrderLineId
              ? await tx.purchaseOrderLine.findFirst({
                  where: TenantPrisma.where(tenantId, {
                    id: line.purchaseOrderLineId,
                  }),
                })
              : null;
            if (line.purchaseOrderLineId && !poLine) {
              throw new NotFoundException('Purchase order line not found');
            }

            let materialId =
              line.materialId?.trim() ||
              goodsReceiptLine?.materialId ||
              poLine?.materialId ||
              null;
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

            const purchaseRequestLineId =
              line.purchaseRequestLineId?.trim() ||
              poLine?.purchaseRequestLineId ||
              null;
            if (purchaseRequestLineId) {
              const requestLine = await tx.purchaseRequestLine.findFirst({
                where: TenantPrisma.where(tenantId, {
                  id: purchaseRequestLineId,
                }),
                select: { id: true },
              });
              if (!requestLine) {
                throw new NotFoundException('Purchase request line not found');
              }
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
            const lineTax = totalNet.mul(
              (supplierTaxPercent ?? new Prisma.Decimal(0)).div(
                new Prisma.Decimal(100),
              ),
            );
            const lineGross = totalNet.plus(lineTax);

            const createdLine = await tx.supplierInvoiceLine.create({
              data: TenantPrisma.createData(tenantId, {
                supplierInvoiceId: id,
                goodsReceiptLineId: goodsReceiptLine?.id || null,
                purchaseOrderLineId: poLine?.id || null,
                purchaseRequestLineId,
                workOrderId:
                  line.workOrderId?.trim() ||
                  poLine?.workOrderId ||
                  invoice.workOrderId,
                vehicleId: line.vehicleId?.trim() || poLine?.vehicleId || null,
                materialId,
                quantity,
                unitCost,
                supplierDiscountPercent,
                supplierTaxPercent,
                unitCostNet,
                totalNet,
                supplierReferenceSnapshot:
                  line.supplierReferenceSnapshot?.trim() || null,
                oemReferenceSnapshot: line.oemReferenceSnapshot?.trim() || null,
                nameSnapshot: line.nameSnapshot.trim(),
              }),
            });

            await propagateMaterialIdToLinkedLines(tx, tenantId, materialId, {
              purchaseRequestLineId,
              purchaseOrderLineId: poLine?.id || null,
              goodsReceiptLineId: goodsReceiptLine?.id || null,
              supplierInvoiceLineId: createdLine.id,
            });

            const shouldApplyStock =
              Boolean(dto.applyStock) && !goodsReceiptLine;
            if (shouldApplyStock) {
              await this.applyStockFromInvoiceLine(
                tx,
                tenantId,
                invoice,
                createdLine.id,
                materialId,
                quantity,
                unitCostNet,
                purchaseRequestLineId,
                poLine?.id || null,
                supplierDiscountPercent,
                line.supplierReferenceSnapshot?.trim() || null,
              );
            }

            computedTotalNet = computedTotalNet.plus(totalNet);
            computedTotalTax = computedTotalTax.plus(lineTax);
            computedTotalGross = computedTotalGross.plus(lineGross);
          }
        }

        if (dto.lines.length > 0) {
          await tx.supplierInvoice.update({
            where: { id },
            data: {
              totalNet: computedTotalNet,
              totalTax: computedTotalTax,
              totalGross: computedTotalGross,
            },
          });
        } else {
          await tx.supplierInvoice.update({
            where: { id },
            data: {
              totalNet: toDecimal(dto.totalNet),
              totalTax: toDecimal(dto.totalTax),
              totalGross: toDecimal(dto.totalGross),
              receivedWithoutDeliveryNote: false,
            },
          });
        }
      }

      if (normalizedGoodsReceiptIds !== undefined) {
        await this.syncReceiptLinksTx(
          tx,
          tenantId,
          id,
          normalizedGoodsReceiptIds,
        );
      }

      await this.reconcileTx(tx, tenantId, id);
      return this.getOneWithTx(tx, tenantId, id);
    });
  }

  async remove(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.supplierInvoice.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: {
          lines: {
            select: {
              id: true,
              inventoryMovementId: true,
              goodsReceiptLineId: true,
            },
          },
          receipts: { select: { id: true } },
          rectificationInvoices: { select: { id: true } },
        },
      });
      if (!invoice) throw new NotFoundException('Supplier invoice not found');

      const lineIds = invoice.lines.map((line) => line.id);
      const linkedSupplierReturnLineCount =
        lineIds.length > 0
          ? await tx.supplierReturnLine.count({
              where: TenantPrisma.where(tenantId, {
                supplierInvoiceLineId: { in: lineIds },
              }),
            })
          : 0;
      const linkedRectificationLineCount =
        lineIds.length > 0
          ? await tx.supplierRectificationInvoiceLine.count({
              where: TenantPrisma.where(tenantId, {
                supplierInvoiceLineId: { in: lineIds },
              }),
            })
          : 0;

      if (invoice.lines.some((line) => Boolean(line.inventoryMovementId))) {
        throw new BadRequestException('La factura ya dio entrada al stock');
      }
      if (
        invoice.receipts.length > 0 ||
        invoice.lines.some((line) => Boolean(line.goodsReceiptLineId))
      ) {
        throw new BadRequestException('La factura está vinculada a albaranes');
      }
      if (
        invoice.rectificationInvoices.length > 0 ||
        linkedSupplierReturnLineCount > 0 ||
        linkedRectificationLineCount > 0
      ) {
        throw new BadRequestException(
          'La factura tiene devoluciones o rectificativas vinculadas',
        );
      }

      await tx.supplierInvoice.delete({ where: { id } });
      return { id, deleted: true };
    });
  }

  async linkReceipts(
    tenantId: string,
    id: string,
    dto: LinkSupplierInvoiceReceiptsDto,
  ) {
    const invoice = await this.prisma.supplierInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!invoice) {
      throw new NotFoundException('Supplier invoice not found');
    }

    const uniqueIds = this.normalizeGoodsReceiptIds(dto.goodsReceiptIds) ?? [];
    if (uniqueIds.length === 0) {
      throw new BadRequestException('goodsReceiptIds cannot be empty');
    }
    await this.ensureGoodsReceiptsBelongToSupplier(
      this.prisma,
      tenantId,
      uniqueIds,
      invoice.supplierId,
    );

    await this.prisma.$transaction(async (tx) => {
      await this.syncReceiptLinksTx(tx, tenantId, id, uniqueIds);
      await this.reconcileTx(tx, tenantId, id);
    });

    return this.getOne(tenantId, id);
  }

  async reconcile(tenantId: string, id: string) {
    await this.prisma.$transaction((tx) => this.reconcileTx(tx, tenantId, id));
    return this.getOne(tenantId, id);
  }

  async reconcileTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    invoiceId: string,
  ) {
    const invoice = await tx.supplierInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id: invoiceId }),
      include: {
        lines: true,
        receipts: {
          include: {
            goodsReceipt: {
              include: { lines: true },
            },
          },
        },
      },
    });
    if (!invoice) throw new NotFoundException('Supplier invoice not found');

    const invoiceLines = invoice.lines;
    const receiptLines = invoice.receipts.flatMap(
      (link) => link.goodsReceipt.lines,
    );

    let reconciliationStatus: SupplierInvoiceReconciliationStatus = 'PENDING';
    let reconciliationDiff: Prisma.JsonValue | null = null;

    if (invoiceLines.length > 0 && receiptLines.length > 0) {
      const issues: Prisma.JsonObject[] = [];
      const remaining = [...receiptLines];

      for (const invLine of invoiceLines) {
        const idx = remaining.findIndex(
          (line) =>
            (line.materialId &&
              invLine.materialId &&
              line.materialId === invLine.materialId) ||
            line.nameSnapshot.trim().toUpperCase() ===
              invLine.nameSnapshot.trim().toUpperCase(),
        );
        if (idx === -1) {
          issues.push({
            type: 'MISSING_RECEIPT_LINE',
            invoiceLineId: invLine.id,
            materialId: invLine.materialId,
            nameSnapshot: invLine.nameSnapshot,
          });
          continue;
        }

        const recLine = remaining[idx];
        remaining.splice(idx, 1);

        if (!invLine.quantity.equals(recLine.quantity)) {
          issues.push({
            type: 'QUANTITY_MISMATCH',
            invoiceLineId: invLine.id,
            goodsReceiptLineId: recLine.id,
            invoiceQuantity: invLine.quantity.toString(),
            receiptQuantity: recLine.quantity.toString(),
          });
        }
        if (!invLine.unitCost.equals(recLine.unitCost)) {
          issues.push({
            type: 'UNIT_COST_MISMATCH',
            invoiceLineId: invLine.id,
            goodsReceiptLineId: recLine.id,
            invoiceUnitCost: invLine.unitCost.toString(),
            receiptUnitCost: recLine.unitCost.toString(),
          });
        }
        const invDiscount =
          invLine.supplierDiscountPercent ?? new Prisma.Decimal(0);
        const recDiscount =
          recLine.supplierDiscountPercent ?? new Prisma.Decimal(0);
        if (!invDiscount.equals(recDiscount)) {
          issues.push({
            type: 'DISCOUNT_MISMATCH',
            invoiceLineId: invLine.id,
            goodsReceiptLineId: recLine.id,
            invoiceDiscount: invDiscount.toString(),
            receiptDiscount: recDiscount.toString(),
          });
        }
      }

      for (const extra of remaining) {
        issues.push({
          type: 'UNMATCHED_RECEIPT_LINE',
          goodsReceiptLineId: extra.id,
          materialId: extra.materialId,
          nameSnapshot: extra.nameSnapshot,
        });
      }

      reconciliationStatus = issues.length === 0 ? 'MATCHED' : 'MISMATCH';
      reconciliationDiff =
        issues.length === 0 ? null : ({ issues } as Prisma.JsonObject);
    }

    await tx.supplierInvoice.update({
      where: { id: invoiceId },
      data: {
        reconciliationStatus,
        reconciliationDiff,
      },
    });
  }

  private async applyStockFromInvoiceLine(
    tx: Prisma.TransactionClient,
    tenantId: string,
    invoice: { id: string; internalNumber: string; supplierId: string | null },
    lineId: string,
    materialId: string,
    quantity: Prisma.Decimal,
    unitCostNet: Prisma.Decimal,
    purchaseRequestLineId: string | null,
    purchaseOrderLineId: string | null,
    supplierDiscountPercent: Prisma.Decimal | null = null,
    supplierReference: string | null = null,
  ) {
    const inventoryItem = await tx.inventoryItem.findFirst({
      where: TenantPrisma.where(tenantId, { materialId }),
    });
    if (!inventoryItem) {
      throw new NotFoundException(
        `Inventory item not found for material ${materialId}`,
      );
    }
    const nextOnHand = inventoryItem.onHand.plus(quantity);
    const averageCost = calculateWeightedAverageCost({
      currentOnHand: inventoryItem.onHand,
      currentAverageCost: inventoryItem.averageCost,
      inboundQuantity: quantity,
      inboundUnitCost: unitCostNet,
    });
    await tx.inventoryItem.update({
      where: { id: inventoryItem.id },
      data: {
        onHand: nextOnHand,
        lastCost: unitCostNet,
        averageCost,
      },
    });

    if (invoice.supplierId && materialId) {
      const existingLink = await tx.supplierProduct.findFirst({
        where: TenantPrisma.where(tenantId, {
          supplierId: invoice.supplierId,
          materialId,
        }),
        select: { id: true },
      });
      if (existingLink) {
        await tx.supplierProduct.update({
          where: { id: existingLink.id },
          data: {
            lastCost: unitCostNet,
            lastDiscountPercent: supplierDiscountPercent,
            ...(supplierReference ? { supplierReference } : {}),
          },
        });
      } else {
        await tx.supplierProduct.create({
          data: TenantPrisma.createData(tenantId, {
            supplierId: invoice.supplierId,
            materialId,
            lastCost: unitCostNet,
            lastDiscountPercent: supplierDiscountPercent,
            supplierReference: supplierReference ?? undefined,
            preferred: true,
          }),
        });
        await tx.supplierProduct.updateMany({
          where: TenantPrisma.where(tenantId, {
            materialId,
            supplierId: { not: invoice.supplierId },
            preferred: true,
          }),
          data: { preferred: false },
        });
      }
    }

    const movement = await tx.inventoryMovement.create({
      data: TenantPrisma.createData(tenantId, {
        materialId,
        inventoryItemId: inventoryItem.id,
        reason: 'PURCHASE_IN',
        deltaOnHand: quantity,
        deltaReserved: new Prisma.Decimal(0),
        quantity,
        refType: 'SUPPLIER_INVOICE_LINE',
        refId: lineId,
        unitCostSnapshot: unitCostNet,
        note: `Supplier invoice ${invoice.internalNumber} without delivery note`,
      }),
    });

    await tx.supplierInvoiceLine.update({
      where: { id: lineId },
      data: { inventoryMovementId: movement.id },
    });
    await tx.supplierInvoice.update({
      where: { id: invoice.id },
      data: { receivedWithoutDeliveryNote: true },
    });

    if (purchaseOrderLineId) {
      const poLine = await tx.purchaseOrderLine.findFirst({
        where: TenantPrisma.where(tenantId, { id: purchaseOrderLineId }),
      });
      if (poLine) {
        await tx.purchaseOrderLine.update({
          where: { id: poLine.id },
          data: {
            receivedQuantity: poLine.receivedQuantity.plus(quantity),
          },
        });
        await this.purchaseOrdersService.syncStatus(
          tx,
          tenantId,
          poLine.purchaseOrderId,
        );
      }
    }

    if (purchaseRequestLineId) {
      const requestLine = await tx.purchaseRequestLine.findFirst({
        where: TenantPrisma.where(tenantId, { id: purchaseRequestLineId }),
      });
      if (requestLine) {
        await tx.purchaseRequestLine.update({
          where: { id: requestLine.id },
          data: {
            receivedQuantity: requestLine.receivedQuantity.plus(quantity),
          },
        });
        await this.purchaseRequestsService.syncRequestStatuses(
          tx,
          tenantId,
          requestLine.purchaseRequestId,
        );
      }
    }
  }

  private normalizeGoodsReceiptIds(
    goodsReceiptIds?: string[],
  ): string[] | undefined {
    if (goodsReceiptIds === undefined) return undefined;
    return Array.from(
      new Set(goodsReceiptIds.map((value) => value.trim()).filter(Boolean)),
    );
  }

  private async ensureGoodsReceiptsBelongToSupplier(
    tx: Prisma.TransactionClient | PrismaService,
    tenantId: string,
    goodsReceiptIds: string[],
    supplierId: string,
  ) {
    if (goodsReceiptIds.length === 0) return;

    const receipts = await tx.goodsReceipt.findMany({
      where: TenantPrisma.where(tenantId, { id: { in: goodsReceiptIds } }),
      select: { id: true, supplierId: true },
    });
    if (receipts.length !== goodsReceiptIds.length) {
      throw new NotFoundException('One or more goods receipts were not found');
    }

    for (const receipt of receipts) {
      if (receipt.supplierId && receipt.supplierId !== supplierId) {
        throw new BadRequestException(
          'All linked receipts must belong to the same supplier as the invoice',
        );
      }
    }
  }

  private async syncReceiptLinksTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    supplierInvoiceId: string,
    goodsReceiptIds: string[],
  ) {
    if (goodsReceiptIds.length === 0) {
      await tx.supplierInvoiceReceipt.deleteMany({
        where: TenantPrisma.where(tenantId, { supplierInvoiceId }),
      });
      return;
    }

    await tx.supplierInvoiceReceipt.deleteMany({
      where: TenantPrisma.where(tenantId, {
        supplierInvoiceId,
        goodsReceiptId: { notIn: goodsReceiptIds },
      }),
    });

    for (const goodsReceiptId of goodsReceiptIds) {
      await tx.supplierInvoiceReceipt.upsert({
        where: {
          tenantId_supplierInvoiceId_goodsReceiptId: {
            tenantId,
            supplierInvoiceId,
            goodsReceiptId,
          },
        },
        create: TenantPrisma.createData(tenantId, {
          supplierInvoiceId,
          goodsReceiptId,
        }),
        update: {},
      });
    }
  }

  private async autoCreateMaterialFromLine(
    tx: Prisma.TransactionClient,
    tenantId: string,
    line: CreateSupplierInvoiceDto['lines'][number],
  ) {
    if (!line) {
      throw new BadRequestException('line is required');
    }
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

  private getOneWithTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
  ) {
    return tx.supplierInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        workOrder: true,
        receipts: {
          include: {
            goodsReceipt: {
              include: { lines: true },
            },
          },
        },
        lines: {
          include: {
            material: true,
            goodsReceiptLine: true,
            purchaseOrderLine: true,
            purchaseRequestLine: true,
            inventoryMovement: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }
}
