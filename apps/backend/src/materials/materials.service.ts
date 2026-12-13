import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { toDecimal } from '../common/utils/decimal.util';
import {
  assertNonNegativeAmount,
  assertPercentRange,
  assertXorValues,
} from '../inventory/lib/inventory-stock.util';
import {
  normalizeInventoryName,
  normalizeInventoryText,
} from '../inventory/lib/inventory-normalization.util';
import { InventorySkuService } from '../inventory/lib/inventory-sku.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateMaterialDto } from './dto/create-material.dto';
import { PreviewMaterialSkuDto } from './dto/preview-material-sku.dto';
import { UpdateMaterialDto } from './dto/update-material.dto';

@Injectable()
export class MaterialsService {
  constructor(
    private prisma: PrismaService,
    @Optional()
    private readonly inventorySkuService: InventorySkuService,
  ) {}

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
      const payload = await this.prepareMaterialPayload(tenantId, dto, tx);
      const material = await tx.material.create({
        data: TenantPrisma.createData(tenantId, payload),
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
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.material.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
      });
      if (!current) {
        throw new NotFoundException('Material not found');
      }

      const payload = await this.prepareMaterialPayload(
        tenantId,
        {
          ...current,
          ...dto,
          sku: dto.sku !== undefined ? dto.sku : (current.sku ?? undefined),
        } as any,
        tx,
      );

      await tx.material.updateMany({
        where: TenantPrisma.where(tenantId, { id }),
        data: payload as Prisma.MaterialUncheckedUpdateManyInput,
      });

      return tx.material.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
      });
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

  async previewSku(tenantId: string, dto: PreviewMaterialSkuDto) {
    const { categoryName, subcategoryName } = await this.resolveSkuHierarchy(
      tenantId,
      dto.categoryId,
      dto.subcategoryId,
      this.prisma,
    );

    return {
      sku: await this.generateSku(
        tenantId,
        dto.brand,
        categoryName,
        subcategoryName,
        {
          type: dto.type,
          tireWidth: dto.tireWidth,
          tireProfile: dto.tireProfile,
          tireRim: dto.tireRim,
        },
      ),
    };
  }

  private async prepareMaterialPayload(
    tenantId: string,
    dto: Partial<CreateMaterialDto>,
    tx: Prisma.TransactionClient,
  ) {
    this.validateMoneyAndPercentOverrides(dto);
    this.validateTireFields(dto);

    const { categoryId, categoryName, subcategoryId, subcategoryName } =
      await this.resolveSkuHierarchy(
        tenantId,
        dto.categoryId,
        dto.subcategoryId,
        tx,
      );

    let sku = dto.sku?.trim().toUpperCase() || null;
    if (!sku) {
      if (!this.inventorySkuService) {
        sku = `MAT-${Date.now()}`;
      } else {
        sku = await this.generateSku(
          tenantId,
          dto.brand,
          categoryName,
          subcategoryName,
          {
            type: dto.type,
            tireWidth: dto.tireWidth,
            tireProfile: dto.tireProfile,
            tireRim: dto.tireRim,
          },
        );
      }
    }

    const name = normalizeInventoryText(dto.name ?? '');
    const brand = normalizeInventoryText(dto.brand ?? '');
    const unit = normalizeInventoryText(dto.unit ?? '');

    if (!name || !brand || !unit) {
      throw new BadRequestException('name, brand and unit are required');
    }

    return {
      sku,
      ean: dto.ean?.trim() || null,
      manufacturerRef: dto.manufacturerRef?.trim() || null,
      name,
      nameNormalized: normalizeInventoryName(name),
      brand,
      unit,
      categoryId,
      subcategoryId,
      location: dto.location?.trim() || null,
      description: dto.description?.trim() || null,
      type: dto.type ?? 'STANDARD',
      salePriceBase: toDecimal(dto.salePriceBase),
      marginOverridePercent: toDecimal(dto.marginOverridePercent),
      taxOverridePercent: toDecimal(dto.taxOverridePercent),
      discountOverridePercent: toDecimal(dto.discountOverridePercent),
      discountOverrideAmount: toDecimal(dto.discountOverrideAmount),
      minStockOverride: toDecimal(dto.minStockOverride),
      tireWidth: dto.tireWidth ?? null,
      tireProfile: dto.tireProfile ?? null,
      tireRim: dto.tireRim ?? null,
      tireLoadIndex: dto.tireLoadIndex ?? null,
      tireSpeedIndex: dto.tireSpeedIndex?.trim() || null,
      tireSeason: dto.tireSeason ?? null,
      pendingNormalization: dto.pendingNormalization ?? false,
    };
  }

  private async resolveSkuHierarchy(
    tenantId: string,
    categoryIdInput: string | null | undefined,
    subcategoryIdInput: string | null | undefined,
    db: Prisma.TransactionClient | PrismaService,
  ) {
    const trimmedSubcategoryId = subcategoryIdInput?.trim() || null;
    const subcategory = trimmedSubcategoryId
      ? await db.inventorySubcategory.findFirst({
          where: TenantPrisma.where(tenantId, { id: trimmedSubcategoryId }),
          select: { id: true, name: true, categoryId: true },
        })
      : null;

    if (trimmedSubcategoryId && !subcategory) {
      throw new NotFoundException('Inventory subcategory not found');
    }

    let categoryId = categoryIdInput?.trim() || null;
    if (subcategory) {
      if (categoryId && subcategory.categoryId !== categoryId) {
        throw new BadRequestException(
          'subcategory.categoryId must match categoryId',
        );
      }
      categoryId = subcategory.categoryId;
    }

    const category = categoryId
      ? await db.inventoryCategory.findFirst({
          where: TenantPrisma.where(tenantId, { id: categoryId }),
          select: { id: true, name: true },
        })
      : null;

    if (categoryId && !category) {
      throw new NotFoundException('Inventory category not found');
    }

    return {
      categoryId,
      categoryName: category?.name ?? null,
      subcategoryId: subcategory?.id ?? null,
      subcategoryName: subcategory?.name ?? null,
    };
  }

  private async generateSku(
    tenantId: string,
    brand: string | null | undefined,
    categoryName: string | null,
    subcategoryName: string | null,
    extra?: {
      type?: string | null;
      tireWidth?: number | null;
      tireProfile?: number | null;
      tireRim?: number | null;
    },
  ) {
    if (!this.inventorySkuService) {
      return `MAT-${Date.now()}`;
    }

    return this.inventorySkuService.generate(tenantId, {
      categoryName,
      subcategoryName,
      brand,
      ...extra,
    });
  }

  private validateMoneyAndPercentOverrides(dto: Partial<CreateMaterialDto>) {
    assertPercentRange(dto.marginOverridePercent, 'marginOverridePercent');
    assertPercentRange(dto.taxOverridePercent, 'taxOverridePercent');
    assertPercentRange(dto.discountOverridePercent, 'discountOverridePercent');
    assertNonNegativeAmount(
      dto.discountOverrideAmount,
      'discountOverrideAmount',
    );
    assertNonNegativeAmount(dto.salePriceBase, 'salePriceBase');
    assertNonNegativeAmount(dto.minStockOverride, 'minStockOverride');
    assertXorValues(
      dto.discountOverridePercent,
      dto.discountOverrideAmount,
      'discountOverridePercent',
      'discountOverrideAmount',
    );
  }

  private validateTireFields(dto: Partial<CreateMaterialDto>) {
    const hasValue = (value: unknown) => {
      if (value === undefined || value === null) return false;
      if (typeof value === 'string') return value.trim().length > 0;
      return true;
    };

    const hasTireData =
      hasValue(dto.tireWidth) ||
      hasValue(dto.tireProfile) ||
      hasValue(dto.tireRim) ||
      hasValue(dto.tireLoadIndex) ||
      hasValue(dto.tireSpeedIndex) ||
      hasValue(dto.tireSeason);

    if ((dto.type ?? 'STANDARD') !== 'TIRE' && hasTireData) {
      throw new BadRequestException('tire fields require type TIRE');
    }
  }
}
