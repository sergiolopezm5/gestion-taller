import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryMovementReason } from '@prisma/client';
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

  async adjust(tenantId: string, materialId: string, dto: AdjustInventoryDto) {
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

      const nextOnHand = item.onHand + dto.delta;
      this.validateStockTransition({
        reason: 'ADJUSTMENT',
        nextOnHand,
        nextReserved: item.reserved,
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
          deltaOnHand: dto.delta,
          deltaReserved: 0,
          note: dto.note?.trim(),
        }),
      });

      return this.toInventoryView(updated);
    });
  }

  private toInventoryView(item: any) {
    return {
      ...item,
      quantity: item.onHand,
    };
  }

  private validateStockTransition({
    reason,
    nextOnHand,
    nextReserved,
    allowNegativeStock,
  }: {
    reason: InventoryMovementReason;
    nextOnHand: number;
    nextReserved: number;
    allowNegativeStock: boolean;
  }) {
    if (nextReserved < 0) {
      throw new BadRequestException('reserved cannot be negative');
    }

    if (nextOnHand >= 0) {
      return;
    }

    const canGoNegative =
      allowNegativeStock &&
      (reason === 'ADJUSTMENT' || reason === 'WORKORDER_CONSUME');

    if (!canGoNegative) {
      throw new BadRequestException('onHand cannot be negative');
    }
  }
}
