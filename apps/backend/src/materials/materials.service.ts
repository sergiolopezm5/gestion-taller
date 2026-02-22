import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateMaterialDto } from './dto/create-material.dto';
import { UpdateMaterialDto } from './dto/update-material.dto';

@Injectable()
export class MaterialsService {
  constructor(private prisma: PrismaService) {}

  list(tenantId: string, active?: string) {
    const activeFilter = this.resolveActiveFilter(active);

    return this.prisma.material.findMany({
      where: TenantPrisma.where(
        tenantId,
        activeFilter === undefined ? {} : { isActive: activeFilter },
      ),
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(tenantId: string, dto: CreateMaterialDto) {
    return this.prisma.$transaction(async (tx) => {
      const material = await tx.material.create({
        data: TenantPrisma.createData(tenantId, {
          sku: dto.sku.trim().toUpperCase(),
          name: dto.name.trim(),
          brand: dto.brand.trim(),
          unit: dto.unit.trim(),
        }),
      });

      await tx.inventoryItem.create({
        data: TenantPrisma.createData(tenantId, {
          materialId: material.id,
          onHand: 0,
          reserved: 0,
        }),
      });

      return material;
    });
  }

  async update(tenantId: string, id: string, dto: UpdateMaterialDto) {
    const result = await this.prisma.material.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        ...(dto.sku !== undefined ? { sku: dto.sku.trim().toUpperCase() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.brand !== undefined ? { brand: dto.brand.trim() } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit.trim() } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Material not found');
    }

    return this.prisma.material.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
  }

  async softDelete(tenantId: string, id: string) {
    const result = await this.prisma.material.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: { isActive: false },
    });

    if (result.count === 0) {
      throw new NotFoundException('Material not found');
    }

    return { success: true };
  }

  private resolveActiveFilter(active?: string): boolean | undefined {
    if (active === 'all') return undefined;
    if (active === 'false') return false;
    return true;
  }
}
