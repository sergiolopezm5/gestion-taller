import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma';

type DbClient = PrismaService | Prisma.TransactionClient;

@Injectable()
export class InventorySettingsResolverService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveForMaterial(
    tenantId: string,
    materialId: string,
    tx?: DbClient,
  ) {
    const db = tx ?? this.prisma;
    const material = await db.material.findFirst({
      where: TenantPrisma.where(tenantId, { id: materialId }),
      select: {
        id: true,
        categoryId: true,
        subcategoryId: true,
        marginOverridePercent: true,
        taxOverridePercent: true,
        discountOverridePercent: true,
        minStockOverride: true,
      },
    });

    if (!material) {
      return null;
    }

    const [defaults, categorySettings, subcategorySettings] = await Promise.all(
      [
        db.tenantInventorySettings.findUnique({ where: { tenantId } }),
        material.categoryId
          ? db.inventoryCategorySettings.findFirst({
              where: TenantPrisma.where(tenantId, {
                categoryId: material.categoryId,
              }),
            })
          : Promise.resolve(null),
        material.subcategoryId
          ? db.inventorySubcategorySettings.findFirst({
              where: TenantPrisma.where(tenantId, {
                subcategoryId: material.subcategoryId,
              }),
            })
          : Promise.resolve(null),
      ],
    );

    return {
      marginPercent:
        material.marginOverridePercent ??
        subcategorySettings?.marginPercent ??
        categorySettings?.marginPercent ??
        defaults?.defaultMarginPercent ??
        new Prisma.Decimal(0),
      taxPercent:
        material.taxOverridePercent ??
        subcategorySettings?.taxPercent ??
        categorySettings?.taxPercent ??
        defaults?.defaultTaxPercent ??
        new Prisma.Decimal(0),
      discountPercent:
        material.discountOverridePercent ??
        subcategorySettings?.discountPercent ??
        categorySettings?.discountPercent ??
        defaults?.defaultDiscountPercent ??
        new Prisma.Decimal(0),
      minStock:
        material.minStockOverride ??
        subcategorySettings?.minStock ??
        categorySettings?.minStock ??
        defaults?.defaultMinStock ??
        new Prisma.Decimal(0),
    };
  }
}
