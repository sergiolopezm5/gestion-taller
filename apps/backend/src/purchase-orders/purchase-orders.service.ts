import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { requireDecimal, toDecimal } from '../common/utils/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';

@Injectable()
export class PurchaseOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string) {
    return this.prisma.purchaseOrder.findMany({
      where: TenantPrisma.where(tenantId),
      include: { supplier: true, lines: true },
      orderBy: { orderedAt: 'desc' },
    });
  }

  async getOne(tenantId: string, id: string) {
    const purchaseOrder = await this.prisma.purchaseOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: { supplier: true, lines: true },
    });
    if (!purchaseOrder) {
      throw new NotFoundException('Purchase order not found');
    }
    return purchaseOrder;
  }

  async create(tenantId: string, dto: CreatePurchaseOrderDto) {
    await this.ensureSupplier(tenantId, dto.supplierId);
    await this.ensureMaterials(tenantId, dto.lines.map((line) => line.materialId));

    return this.prisma.$transaction(async (tx) => {
      const purchaseOrder = await tx.purchaseOrder.create({
        data: TenantPrisma.createData(tenantId, {
          supplierId: dto.supplierId,
          poNumber: dto.poNumber.trim(),
          status: dto.status ?? 'DRAFT',
          notes: dto.notes?.trim() || null,
          orderedAt: dto.orderedAt ? new Date(dto.orderedAt) : new Date(),
        }),
      });

      if (dto.lines.length > 0) {
        await tx.purchaseOrderLine.createMany({
          data: dto.lines.map((line) => ({
            ...TenantPrisma.createData(tenantId, {
              purchaseOrderId: purchaseOrder.id,
              materialId: line.materialId,
              quantity: requireDecimal(line.quantity, 'quantity'),
              unitCost: toDecimal(line.unitCost),
              supplierReferenceSnapshot: line.supplierReferenceSnapshot?.trim() || null,
              nameSnapshot: line.nameSnapshot.trim(),
            }),
          })),
        });
      }

      return tx.purchaseOrder.findUnique({
        where: { id: purchaseOrder.id },
        include: { supplier: true, lines: true },
      });
    });
  }

  async update(tenantId: string, id: string, dto: UpdatePurchaseOrderDto) {
    const existing = await this.prisma.purchaseOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: { lines: true },
    });
    if (!existing) {
      throw new NotFoundException('Purchase order not found');
    }

    if (dto.supplierId) {
      await this.ensureSupplier(tenantId, dto.supplierId);
    }

    if (dto.lines) {
      await this.ensureMaterials(tenantId, dto.lines.map((line) => line.materialId));
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
          ...(dto.poNumber !== undefined ? { poNumber: dto.poNumber.trim() } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          ...(dto.orderedAt !== undefined ? { orderedAt: new Date(dto.orderedAt) } : {}),
        },
      });

      if (dto.lines) {
        await tx.purchaseOrderLine.deleteMany({
          where: TenantPrisma.where(tenantId, { purchaseOrderId: id }),
        });
        if (dto.lines.length > 0) {
          await tx.purchaseOrderLine.createMany({
            data: dto.lines.map((line) => ({
              ...TenantPrisma.createData(tenantId, {
                purchaseOrderId: id,
                materialId: line.materialId,
                quantity: requireDecimal(line.quantity, 'quantity'),
                unitCost: toDecimal(line.unitCost),
                supplierReferenceSnapshot: line.supplierReferenceSnapshot?.trim() || null,
                nameSnapshot: line.nameSnapshot.trim(),
              }),
            })),
          });
        }
      }

      return tx.purchaseOrder.findUnique({
        where: { id },
        include: { supplier: true, lines: true },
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

  private async ensureMaterials(tenantId: string, materialIds: string[]) {
    const uniqueIds = Array.from(new Set(materialIds));
    if (uniqueIds.length === 0) {
      throw new BadRequestException('At least one purchase order line is required');
    }
    const count = await this.prisma.material.count({
      where: TenantPrisma.where(tenantId, { id: { in: uniqueIds } }),
    });
    if (count !== uniqueIds.length) {
      throw new NotFoundException('One or more materials were not found');
    }
  }
}
