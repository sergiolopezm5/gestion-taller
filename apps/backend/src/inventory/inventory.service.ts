import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryMovementReason, Prisma } from '@prisma/client';
import { decimalToNumber, requireDecimal } from '../common/utils/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';

@Injectable()
export class InventoryService {
  constructor(private prisma: PrismaService) {}

  list(tenantId: string) {
    return this.prisma.inventoryItem.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        material: true,
      },
      orderBy: { createdAt: 'desc' },
    }).then((items) => items.map((item) => this.toInventoryView(item)));
  }

  search(tenantId: string, q: string, limit?: number) {
    const query = q.trim();
    if (!query) return Promise.resolve([]);
    const take = Math.min(Math.max(limit ?? 10, 1), 25);

    return this.prisma.inventoryItem.findMany({
      where: TenantPrisma.where(tenantId, {
        material: {
          isActive: true,
          OR: [
            { sku: { contains: query, mode: 'insensitive' } },
            { name: { contains: query, mode: 'insensitive' } },
          ],
        },
      }),
      include: {
        material: {
          select: { id: true, sku: true, name: true, brand: true, unit: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take,
    }).then((items) =>
      items.map((item) => ({
        inventoryItemId: item.id,
        materialId: item.materialId,
        sku: item.material.sku,
        name: item.material.name,
        brand: item.material.brand,
        unit: item.material.unit,
        onHand: decimalToNumber(item.onHand),
      })),
    );
  }

  async adjust(tenantId: string, materialId: string, dto: AdjustInventoryDto) {
    const delta = requireDecimal(dto.delta, 'delta');
    if (delta.equals(new Prisma.Decimal(0))) {
      throw new BadRequestException('delta cannot be zero');
    }

    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: { allowNegativeStock: true },
    });

    return this.prisma.$transaction(async (tx) => {
      const material = await tx.material.findFirst({
        where: TenantPrisma.where(tenantId, { id: materialId }),
        select: { id: true },
      });

      if (!material) {
        throw new NotFoundException('Material not found');
      }

      const item = await tx.inventoryItem.findFirst({
        where: TenantPrisma.where(tenantId, { materialId }),
      });

      if (!item) {
        throw new NotFoundException('Inventory item not found');
      }

      const currentOnHand = this.toDecimal(item.onHand);
      const currentReserved = this.toDecimal(item.reserved);
      const nextOnHand = currentOnHand.plus(delta);
      this.validateStockTransition({
        reason: 'ADJUSTMENT',
        nextOnHand,
        nextReserved: currentReserved,
        allowNegativeStock: settings?.allowNegativeStock ?? false,
      });

      const updated = await tx.inventoryItem.update({
        where: { id: item.id },
        data: { onHand: nextOnHand },
        include: { material: true },
      });

      await tx.inventoryMovement.create({
        data: TenantPrisma.createData(tenantId, {
          materialId,
          inventoryItemId: item.id,
          reason: 'ADJUSTMENT',
          deltaOnHand: delta,
          deltaReserved: new Prisma.Decimal(0),
          note: dto.note?.trim(),
        }),
      });

      return this.toInventoryView(updated);
    });
  }

  private toInventoryView(item: any) {
    return {
      ...item,
      onHand: decimalToNumber(item.onHand),
      reserved: decimalToNumber(item.reserved),
      quantity: decimalToNumber(item.onHand),
    };
  }

  private validateStockTransition({
    reason,
    nextOnHand,
    nextReserved,
    allowNegativeStock,
  }: {
    reason: InventoryMovementReason;
    nextOnHand: Prisma.Decimal;
    nextReserved: Prisma.Decimal;
    allowNegativeStock: boolean;
  }) {
    if (nextReserved.lessThan(0)) {
      throw new BadRequestException('reserved cannot be negative');
    }

    if (!nextOnHand.lessThan(0)) {
      return;
    }

    const canGoNegative =
      allowNegativeStock &&
      (reason === 'ADJUSTMENT' || reason === 'WORKORDER_CONSUME');

    if (!canGoNegative) {
      throw new BadRequestException('onHand cannot be negative');
    }
  }

  private toDecimal(value: Prisma.Decimal | number | string) {
    return requireDecimal(value, 'decimal');
  }
}
