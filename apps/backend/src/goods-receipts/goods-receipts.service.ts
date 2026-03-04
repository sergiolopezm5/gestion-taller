import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { decimalToNumber, requireDecimal, toDecimal } from '../common/utils/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { calculateWeightedAverageCost, assertPercentRange, assertNonNegativeAmount } from '../inventory/lib/inventory-stock.util';
import { CreateGoodsReceiptDto } from './dto/create-goods-receipt.dto';

@Injectable()
export class GoodsReceiptsService {
  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string) {
    return this.prisma.goodsReceipt.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        supplier: true,
        purchaseOrder: true,
        lines: true,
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
        lines: true,
      },
    });
    if (!receipt) {
      throw new NotFoundException('Goods receipt not found');
    }
    return receipt;
  }

  async create(tenantId: string, dto: CreateGoodsReceiptDto) {
    if (dto.lines.length === 0) {
      throw new BadRequestException('At least one goods receipt line is required');
    }

    await this.ensureSupplier(tenantId, dto.supplierId);
    if (dto.purchaseOrderId) {
      const purchaseOrder = await this.prisma.purchaseOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id: dto.purchaseOrderId }),
      });
      if (!purchaseOrder) {
        throw new NotFoundException('Purchase order not found');
      }
      if (purchaseOrder.supplierId !== dto.supplierId) {
        throw new BadRequestException('Purchase order supplier does not match goods receipt supplier');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const receipt = await tx.goodsReceipt.create({
        data: TenantPrisma.createData(tenantId, {
          supplierId: dto.supplierId,
          purchaseOrderId: dto.purchaseOrderId ?? null,
          receiptNumber: dto.receiptNumber.trim(),
          receivedAt: new Date(dto.receivedAt),
        }),
      });

      const createdLines: any[] = [];

      for (const line of dto.lines) {
        const quantity = requireDecimal(line.quantity, 'quantity');
        const unitCost = requireDecimal(line.unitCost, 'unitCost');
        assertPercentRange(line.supplierDiscountPercent, 'supplierDiscountPercent');
        assertPercentRange(line.supplierTaxPercent, 'supplierTaxPercent');
        assertNonNegativeAmount(line.unitCost, 'unitCost');

        const inventoryItem = await tx.inventoryItem.findFirst({
          where: TenantPrisma.where(tenantId, { materialId: line.materialId }),
          include: { material: true },
        });

        if (!inventoryItem) {
          throw new NotFoundException('Inventory item not found');
        }

        const supplierDiscountPercent = toDecimal(line.supplierDiscountPercent);
        const supplierTaxPercent = toDecimal(line.supplierTaxPercent);
        const discountFactor = new Prisma.Decimal(1).minus(
          (supplierDiscountPercent ?? new Prisma.Decimal(0)).div(new Prisma.Decimal(100)),
        );
        const unitCostNet = unitCost.mul(discountFactor);
        const totalNet = unitCostNet.mul(quantity);

        const receiptLine = await tx.goodsReceiptLine.create({
          data: TenantPrisma.createData(tenantId, {
            goodsReceiptId: receipt.id,
            materialId: line.materialId,
            quantity,
            unitCost,
            supplierDiscountPercent,
            supplierTaxPercent,
            unitCostNet,
            totalNet,
            supplierReferenceSnapshot: line.supplierReferenceSnapshot?.trim() || null,
            nameSnapshot: line.nameSnapshot.trim(),
          }),
        });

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

        await tx.inventoryMovement.create({
          data: TenantPrisma.createData(tenantId, {
            materialId: line.materialId,
            inventoryItemId: inventoryItem.id,
            reason: 'PURCHASE_IN',
            deltaOnHand: quantity,
            deltaReserved: new Prisma.Decimal(0),
            quantity,
            refType: 'GOODS_RECEIPT_LINE',
            refId: receiptLine.id,
            unitCostSnapshot: unitCostNet,
            note: `Goods receipt ${receipt.receiptNumber}`,
          }),
        });

        const existingSupplierProduct = await tx.supplierProduct.findFirst({
          where: TenantPrisma.where(tenantId, {
            supplierId: dto.supplierId,
            materialId: line.materialId,
          }),
        });

        if (existingSupplierProduct) {
          await tx.supplierProduct.update({
            where: { id: existingSupplierProduct.id },
            data: {
              supplierReference: line.supplierReferenceSnapshot?.trim() || null,
              lastCost: unitCostNet,
              lastDiscountPercent: supplierDiscountPercent,
            },
          });
        } else {
          await tx.supplierProduct.create({
            data: TenantPrisma.createData(tenantId, {
              supplierId: dto.supplierId,
              materialId: line.materialId,
              supplierReference: line.supplierReferenceSnapshot?.trim() || null,
              lastCost: unitCostNet,
              lastDiscountPercent: supplierDiscountPercent,
              preferred: false,
            }),
          });
        }

        createdLines.push({
          ...receiptLine,
          quantity: decimalToNumber(receiptLine.quantity),
          unitCost: decimalToNumber(receiptLine.unitCost),
          unitCostNet: decimalToNumber(receiptLine.unitCostNet),
          totalNet: decimalToNumber(receiptLine.totalNet),
        });
      }

      if (dto.purchaseOrderId) {
        await tx.purchaseOrder.update({
          where: { id: dto.purchaseOrderId },
          data: { status: 'PARTIALLY_RECEIVED' },
        });
      }

      return tx.goodsReceipt.findUnique({
        where: { id: receipt.id },
        include: {
          supplier: true,
          purchaseOrder: true,
          lines: true,
        },
      });
    });
  }

  private async ensureSupplier(tenantId: string, supplierId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: TenantPrisma.where(tenantId, { id: supplierId }),
      select: { id: true },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }
  }
}
