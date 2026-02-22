import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateWorkOrderPartDto } from './dto/create-work-order-part.dto';

@Injectable()
export class WorkOrderPartsService {
  constructor(private readonly prisma: PrismaService) {}

  async listByWorkOrder(tenantId: string, workOrderId: string) {
    await this.ensureWorkOrderExists(tenantId, workOrderId);

    return this.prisma.workOrderPart.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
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
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(tenantId: string, workOrderId: string, dto: CreateWorkOrderPartDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.ensureWorkOrderExists(tenantId, workOrderId, tx);
      await this.ensureMaterialExists(tenantId, dto.materialId, tx);
      const allowNegativeStock = await this.getAllowNegativeStock(tenantId, tx);

      const inventoryItem = await tx.inventoryItem.findFirst({
        where: TenantPrisma.where(tenantId, { materialId: dto.materialId }),
      });

      if (!inventoryItem) {
        throw new NotFoundException('Inventory item not found');
      }

      const nextOnHand = inventoryItem.onHand - dto.qtyRequested;
      if (!allowNegativeStock && nextOnHand < 0) {
        throw new BadRequestException('Not enough stock to add this part');
      }

      await tx.inventoryItem.update({
        where: { id: inventoryItem.id },
        data: { onHand: nextOnHand },
      });

      await tx.inventoryMovement.create({
        data: TenantPrisma.createData(tenantId, {
          materialId: dto.materialId,
          inventoryItemId: inventoryItem.id,
          reason: 'WORKORDER_CONSUME',
          deltaOnHand: -dto.qtyRequested,
          deltaReserved: 0,
          note: `WO ${workOrderId} add part`,
        }),
      });

      const existingPart = await tx.workOrderPart.findFirst({
        where: TenantPrisma.where(tenantId, {
          workOrderId,
          materialId: dto.materialId,
          status: { not: 'CANCELLED' },
        }),
      });

      if (existingPart) {
        const nextRequested = existingPart.qtyRequested + dto.qtyRequested;
        const nextUsed = existingPart.qtyUsed + dto.qtyRequested;

        return tx.workOrderPart.update({
          where: { id: existingPart.id },
          data: {
            qtyRequested: nextRequested,
            qtyUsed: nextUsed,
            status: this.computeStatus({
              qtyRequested: nextRequested,
              qtyReserved: existingPart.qtyReserved,
              qtyUsed: nextUsed,
            }),
          },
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
          },
        });
      }

      return tx.workOrderPart.create({
        data: TenantPrisma.createData(tenantId, {
          workOrderId,
          materialId: dto.materialId,
          qtyRequested: dto.qtyRequested,
          qtyReserved: 0,
          qtyUsed: dto.qtyRequested,
          status: 'USED',
        }),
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
        },
      });
    });
  }

  async remove(tenantId: string, workOrderId: string, partId: string) {
    return this.prisma.$transaction(async (tx) => {
      const { part, inventoryItem } = await this.loadPartWithInventory(
        tenantId,
        workOrderId,
        partId,
        tx,
      );

      const nextReserved = inventoryItem.reserved - part.qtyReserved;
      if (nextReserved < 0) {
        throw new BadRequestException('reserved cannot be negative');
      }

      const restockQty = part.qtyUsed;
      await tx.inventoryItem.update({
        where: { id: inventoryItem.id },
        data: {
          onHand: inventoryItem.onHand + restockQty,
          reserved: nextReserved,
        },
      });

      await tx.inventoryMovement.create({
        data: TenantPrisma.createData(tenantId, {
          materialId: part.materialId,
          inventoryItemId: inventoryItem.id,
          reason: 'ADJUSTMENT',
          deltaOnHand: restockQty,
          deltaReserved: -part.qtyReserved,
          note: `WO ${workOrderId} remove part ${part.id}`,
        }),
      });

      await tx.workOrderPart.delete({
        where: { id: part.id },
      });

      return { success: true };
    });
  }

  async reserve(tenantId: string, workOrderId: string, partId: string, qty: number) {
    return this.prisma.$transaction(async (tx) => {
      const allowNegativeStock = await this.getAllowNegativeStock(tenantId, tx);
      const { part, inventoryItem } = await this.loadPartWithInventory(
        tenantId,
        workOrderId,
        partId,
        tx,
      );

      const pendingToReserve = part.qtyRequested - part.qtyReserved - part.qtyUsed;
      if (qty > pendingToReserve) {
        throw new BadRequestException('Quantity exceeds requested pending amount');
      }

      const available = inventoryItem.onHand - inventoryItem.reserved;
      if (!allowNegativeStock && qty > available) {
        throw new BadRequestException('Not enough available stock to reserve');
      }

      const nextInventoryReserved = inventoryItem.reserved + qty;
      const nextPartReserved = part.qtyReserved + qty;

      await tx.inventoryItem.update({
        where: { id: inventoryItem.id },
        data: { reserved: nextInventoryReserved },
      });

      await tx.inventoryMovement.create({
        data: TenantPrisma.createData(tenantId, {
          materialId: part.materialId,
          inventoryItemId: inventoryItem.id,
          reason: 'WORKORDER_RESERVE',
          deltaOnHand: 0,
          deltaReserved: qty,
          note: `WO ${workOrderId} part ${part.id}`,
        }),
      });

      return tx.workOrderPart.update({
        where: { id: part.id },
        data: {
          qtyReserved: nextPartReserved,
          status: this.computeStatus({
            qtyRequested: part.qtyRequested,
            qtyReserved: nextPartReserved,
            qtyUsed: part.qtyUsed,
          }),
        },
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
        },
      });
    });
  }

  async consume(tenantId: string, workOrderId: string, partId: string, qty: number) {
    return this.prisma.$transaction(async (tx) => {
      const allowNegativeStock = await this.getAllowNegativeStock(tenantId, tx);
      const { part, inventoryItem } = await this.loadPartWithInventory(
        tenantId,
        workOrderId,
        partId,
        tx,
      );

      if (qty > part.qtyReserved) {
        throw new BadRequestException('Cannot consume more than reserved quantity');
      }

      const nextInventoryReserved = inventoryItem.reserved - qty;
      const nextOnHand = inventoryItem.onHand - qty;
      const nextPartReserved = part.qtyReserved - qty;
      const nextPartUsed = part.qtyUsed + qty;

      if (nextInventoryReserved < 0) {
        throw new BadRequestException('reserved cannot be negative');
      }

      if (!allowNegativeStock && nextOnHand < 0) {
        throw new BadRequestException('onHand cannot be negative');
      }

      await tx.inventoryItem.update({
        where: { id: inventoryItem.id },
        data: {
          reserved: nextInventoryReserved,
          onHand: nextOnHand,
        },
      });

      await tx.inventoryMovement.create({
        data: TenantPrisma.createData(tenantId, {
          materialId: part.materialId,
          inventoryItemId: inventoryItem.id,
          reason: 'WORKORDER_CONSUME',
          deltaOnHand: -qty,
          deltaReserved: -qty,
          note: `WO ${workOrderId} part ${part.id}`,
        }),
      });

      return tx.workOrderPart.update({
        where: { id: part.id },
        data: {
          qtyReserved: nextPartReserved,
          qtyUsed: nextPartUsed,
          status: this.computeStatus({
            qtyRequested: part.qtyRequested,
            qtyReserved: nextPartReserved,
            qtyUsed: nextPartUsed,
          }),
        },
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
        },
      });
    });
  }

  async release(tenantId: string, workOrderId: string, partId: string, qty: number) {
    return this.prisma.$transaction(async (tx) => {
      const { part, inventoryItem } = await this.loadPartWithInventory(
        tenantId,
        workOrderId,
        partId,
        tx,
      );

      if (qty > part.qtyReserved) {
        throw new BadRequestException('Cannot release more than reserved quantity');
      }

      const nextInventoryReserved = inventoryItem.reserved - qty;
      const nextPartReserved = part.qtyReserved - qty;

      if (nextInventoryReserved < 0) {
        throw new BadRequestException('reserved cannot be negative');
      }

      await tx.inventoryItem.update({
        where: { id: inventoryItem.id },
        data: {
          reserved: nextInventoryReserved,
        },
      });

      await tx.inventoryMovement.create({
        data: TenantPrisma.createData(tenantId, {
          materialId: part.materialId,
          inventoryItemId: inventoryItem.id,
          reason: 'WORKORDER_RELEASE',
          deltaOnHand: 0,
          deltaReserved: -qty,
          note: `WO ${workOrderId} part ${part.id}`,
        }),
      });

      return tx.workOrderPart.update({
        where: { id: part.id },
        data: {
          qtyReserved: nextPartReserved,
          status: this.computeStatus({
            qtyRequested: part.qtyRequested,
            qtyReserved: nextPartReserved,
            qtyUsed: part.qtyUsed,
          }),
        },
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
        },
      });
    });
  }

  private computeStatus({
    qtyRequested,
    qtyReserved,
    qtyUsed,
  }: {
    qtyRequested: number;
    qtyReserved: number;
    qtyUsed: number;
  }): 'REQUESTED' | 'RESERVED' | 'USED' {
    if (qtyUsed >= qtyRequested) {
      return 'USED';
    }

    if (qtyReserved > 0) {
      return 'RESERVED';
    }

    return 'REQUESTED';
  }

  private async loadPartWithInventory(
    tenantId: string,
    workOrderId: string,
    partId: string,
    tx: Prisma.TransactionClient,
  ) {
    await this.ensureWorkOrderExists(tenantId, workOrderId, tx);

    const part = await tx.workOrderPart.findFirst({
      where: TenantPrisma.where(tenantId, { id: partId, workOrderId }),
    });

    if (!part) {
      throw new NotFoundException('Work order part not found');
    }

    if (part.status === 'CANCELLED') {
      throw new BadRequestException('Cannot modify a cancelled part');
    }

    const inventoryItem = await tx.inventoryItem.findFirst({
      where: TenantPrisma.where(tenantId, { materialId: part.materialId }),
    });

    if (!inventoryItem) {
      throw new NotFoundException('Inventory item not found');
    }

    return { part, inventoryItem };
  }

  private async ensureMaterialExists(
    tenantId: string,
    materialId: string,
    tx: Prisma.TransactionClient,
  ) {
    const material = await tx.material.findFirst({
      where: TenantPrisma.where(tenantId, { id: materialId }),
      select: { id: true },
    });

    if (!material) {
      throw new NotFoundException('Material not found');
    }
  }

  private async ensureWorkOrderExists(
    tenantId: string,
    workOrderId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    const workOrder = await db.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true },
    });

    if (!workOrder) {
      throw new NotFoundException('Work order not found');
    }
  }

  private async getAllowNegativeStock(
    tenantId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const settings = await tx.tenantSettings.findUnique({
      where: { tenantId },
      select: { allowNegativeStock: true },
    });

    return settings?.allowNegativeStock ?? false;
  }
}
