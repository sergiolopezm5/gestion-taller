import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  decimalToNumber,
  requireDecimal,
  toDecimal,
} from '../common/utils/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { CreateInventoryCategoryDto } from './dto/create-inventory-category.dto';
import { CreateInventorySubcategoryDto } from './dto/create-inventory-subcategory.dto';
import { CreateOpeningBalanceDto } from './dto/create-opening-balance.dto';
import { CreateSupplierProductDto } from './dto/create-supplier-product.dto';
import { UpdateInventoryCategoryDto } from './dto/update-inventory-category.dto';
import { UpdateInventoryScopeSettingsDto } from './dto/update-inventory-scope-settings.dto';
import { UpdateInventorySubcategoryDto } from './dto/update-inventory-subcategory.dto';
import { UpdateSupplierProductDto } from './dto/update-supplier-product.dto';
import { UpdateTenantInventorySettingsDto } from './dto/update-tenant-inventory-settings.dto';
import {
  calculateSuggestedSaleUnitPrice,
  calculateSuggestedSaleUnitPriceNet,
} from './lib/inventory-pricing.util';
import { InventorySettingsResolverService } from './lib/inventory-settings-resolver.service';
import {
  assertNonNegativeAmount,
  assertPercentRange,
  calculateWeightedAverageCost,
} from './lib/inventory-stock.util';

@Injectable()
export class InventoryService {
  constructor(
    private prisma: PrismaService,
    @Optional()
    private readonly inventorySettingsResolver: InventorySettingsResolverService,
  ) {}

  async list(tenantId: string) {
    const items = await this.prisma.inventoryItem.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        material: {
          include: {
            supplierProducts: {
              include: { supplier: true },
              orderBy: [{ preferred: 'desc' }, { updatedAt: 'desc' }],
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return Promise.all(
      items.map((item) => this.toInventoryView(tenantId, item)),
    );
  }

  async listPendingNormalization(tenantId: string) {
    return this.prisma.material.findMany({
      where: TenantPrisma.where(tenantId, {
        pendingNormalization: true,
      }),
      include: {
        inventoryItem: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  search(tenantId: string, q: string, limit?: number) {
    const query = q.trim();
    const take = Math.min(Math.max(limit ?? 10, 1), 25);

    // Without a query, return the most recently updated items so pickers can
    // show suggestions as soon as the input receives focus.
    return this.prisma.inventoryItem
      .findMany({
        where: TenantPrisma.where(tenantId, {
          material: {
            isActive: true,
            ...(query
              ? {
                  OR: [
                    { sku: { contains: query, mode: 'insensitive' } },
                    { ean: { contains: query, mode: 'insensitive' } },
                    {
                      manufacturerRef: { contains: query, mode: 'insensitive' },
                    },
                    { name: { contains: query, mode: 'insensitive' } },
                    {
                      nameNormalized: {
                        contains: query.toUpperCase(),
                        mode: 'insensitive',
                      },
                    },
                    { brand: { contains: query, mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
        }),
        include: {
          material: {
            select: {
              id: true,
              sku: true,
              ean: true,
              manufacturerRef: true,
              name: true,
              brand: true,
              unit: true,
              type: true,
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
        take,
      })
      .then((items) =>
        items.map((item) => ({
          inventoryItemId: item.id,
          materialId: item.materialId,
          sku: item.material.sku ?? '',
          ean: item.material.ean,
          manufacturerRef: item.material.manufacturerRef,
          name: item.material.name,
          brand: item.material.brand,
          unit: item.material.unit,
          type: item.material.type,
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
          quantity: delta,
          refType: 'MANUAL_ADJUSTMENT',
          note: dto.note?.trim(),
        }),
      });

      return this.toInventoryView(tenantId, updated);
    });
  }

  async listCategories(tenantId: string) {
    return this.prisma.inventoryCategory.findMany({
      where: TenantPrisma.where(tenantId),
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
  }

  createCategory(tenantId: string, dto: CreateInventoryCategoryDto) {
    return this.prisma.inventoryCategory.create({
      data: TenantPrisma.createData(tenantId, {
        name: dto.name.trim(),
        position: dto.position ?? 0,
      }),
    });
  }

  async updateCategory(
    tenantId: string,
    id: string,
    dto: UpdateInventoryCategoryDto,
  ) {
    const result = await this.prisma.inventoryCategory.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Inventory category not found');
    }

    return this.prisma.inventoryCategory.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
  }

  async removeCategory(tenantId: string, id: string) {
    const inUse = await this.prisma.material.count({
      where: TenantPrisma.where(tenantId, { categoryId: id }),
    });
    if (inUse > 0) {
      throw new BadRequestException(
        'Cannot delete a category with assigned materials',
      );
    }

    const result = await this.prisma.inventoryCategory.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (result.count === 0) {
      throw new NotFoundException('Inventory category not found');
    }
    return { success: true };
  }

  listSubcategories(tenantId: string, categoryId?: string) {
    return this.prisma.inventorySubcategory.findMany({
      where: TenantPrisma.where(tenantId, categoryId ? { categoryId } : {}),
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
  }

  async createSubcategory(
    tenantId: string,
    dto: CreateInventorySubcategoryDto,
  ) {
    await this.ensureCategory(tenantId, dto.categoryId);
    return this.prisma.inventorySubcategory.create({
      data: TenantPrisma.createData(tenantId, {
        categoryId: dto.categoryId,
        name: dto.name.trim(),
        position: dto.position ?? 0,
      }),
    });
  }

  async updateSubcategory(
    tenantId: string,
    id: string,
    dto: UpdateInventorySubcategoryDto,
  ) {
    if (dto.categoryId) {
      await this.ensureCategory(tenantId, dto.categoryId);
    }

    const result = await this.prisma.inventorySubcategory.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Inventory subcategory not found');
    }

    return this.prisma.inventorySubcategory.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
  }

  async removeSubcategory(tenantId: string, id: string) {
    const inUse = await this.prisma.material.count({
      where: TenantPrisma.where(tenantId, { subcategoryId: id }),
    });
    if (inUse > 0) {
      throw new BadRequestException(
        'Cannot delete a subcategory with assigned materials',
      );
    }

    const result = await this.prisma.inventorySubcategory.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (result.count === 0) {
      throw new NotFoundException('Inventory subcategory not found');
    }
    return { success: true };
  }

  async getInventorySettings(tenantId: string) {
    const existing = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    });

    if (existing) {
      return existing;
    }

    return this.prisma.tenantInventorySettings.create({
      data: { tenantId },
    });
  }

  async updateInventorySettings(
    tenantId: string,
    dto: UpdateTenantInventorySettingsDto,
  ) {
    this.validateTenantSettingsPayload(dto);

    return this.prisma.tenantInventorySettings.upsert({
      where: { tenantId },
      create: {
        tenantId,
        defaultTaxPercent:
          toDecimal(dto.defaultTaxPercent) ?? new Prisma.Decimal(21),
        defaultMarginPercent:
          toDecimal(dto.defaultMarginPercent) ?? new Prisma.Decimal(0),
        defaultDiscountPercent:
          toDecimal(dto.defaultDiscountPercent) ?? new Prisma.Decimal(0),
        defaultMinStock:
          toDecimal(dto.defaultMinStock) ?? new Prisma.Decimal(0),
      },
      update: {
        ...(dto.defaultTaxPercent !== undefined
          ? { defaultTaxPercent: toDecimal(dto.defaultTaxPercent) }
          : {}),
        ...(dto.defaultMarginPercent !== undefined
          ? { defaultMarginPercent: toDecimal(dto.defaultMarginPercent) }
          : {}),
        ...(dto.defaultDiscountPercent !== undefined
          ? { defaultDiscountPercent: toDecimal(dto.defaultDiscountPercent) }
          : {}),
        ...(dto.defaultMinStock !== undefined
          ? { defaultMinStock: toDecimal(dto.defaultMinStock) }
          : {}),
      },
    });
  }

  async getCategorySettings(tenantId: string, categoryId: string) {
    await this.ensureCategory(tenantId, categoryId);
    return (
      (await this.prisma.inventoryCategorySettings.findFirst({
        where: TenantPrisma.where(tenantId, { categoryId }),
      })) ?? {
        categoryId,
        taxPercent: null,
        marginPercent: null,
        discountPercent: null,
        minStock: null,
      }
    );
  }

  async updateCategorySettings(
    tenantId: string,
    categoryId: string,
    dto: UpdateInventoryScopeSettingsDto,
  ) {
    await this.ensureCategory(tenantId, categoryId);
    this.validateScopeSettingsPayload(dto);

    return this.prisma.inventoryCategorySettings.upsert({
      where: { tenantId_categoryId: { tenantId, categoryId } },
      create: TenantPrisma.createData(tenantId, {
        categoryId,
        taxPercent: toDecimal(dto.taxPercent),
        marginPercent: toDecimal(dto.marginPercent),
        discountPercent: toDecimal(dto.discountPercent),
        minStock: toDecimal(dto.minStock),
      }),
      update: {
        ...(dto.taxPercent !== undefined
          ? { taxPercent: toDecimal(dto.taxPercent) }
          : {}),
        ...(dto.marginPercent !== undefined
          ? { marginPercent: toDecimal(dto.marginPercent) }
          : {}),
        ...(dto.discountPercent !== undefined
          ? { discountPercent: toDecimal(dto.discountPercent) }
          : {}),
        ...(dto.minStock !== undefined
          ? { minStock: toDecimal(dto.minStock) }
          : {}),
      },
    });
  }

  async getSubcategorySettings(tenantId: string, subcategoryId: string) {
    await this.ensureSubcategory(tenantId, subcategoryId);
    return (
      (await this.prisma.inventorySubcategorySettings.findFirst({
        where: TenantPrisma.where(tenantId, { subcategoryId }),
      })) ?? {
        subcategoryId,
        taxPercent: null,
        marginPercent: null,
        discountPercent: null,
        minStock: null,
      }
    );
  }

  async updateSubcategorySettings(
    tenantId: string,
    subcategoryId: string,
    dto: UpdateInventoryScopeSettingsDto,
  ) {
    await this.ensureSubcategory(tenantId, subcategoryId);
    this.validateScopeSettingsPayload(dto);

    return this.prisma.inventorySubcategorySettings.upsert({
      where: { tenantId_subcategoryId: { tenantId, subcategoryId } },
      create: TenantPrisma.createData(tenantId, {
        subcategoryId,
        taxPercent: toDecimal(dto.taxPercent),
        marginPercent: toDecimal(dto.marginPercent),
        discountPercent: toDecimal(dto.discountPercent),
        minStock: toDecimal(dto.minStock),
      }),
      update: {
        ...(dto.taxPercent !== undefined
          ? { taxPercent: toDecimal(dto.taxPercent) }
          : {}),
        ...(dto.marginPercent !== undefined
          ? { marginPercent: toDecimal(dto.marginPercent) }
          : {}),
        ...(dto.discountPercent !== undefined
          ? { discountPercent: toDecimal(dto.discountPercent) }
          : {}),
        ...(dto.minStock !== undefined
          ? { minStock: toDecimal(dto.minStock) }
          : {}),
      },
    });
  }

  async openingBalance(tenantId: string, dto: CreateOpeningBalanceDto) {
    const results = await this.prisma.$transaction(async (tx) => {
      const created: any[] = [];
      for (const line of dto.lines) {
        const quantity = requireDecimal(line.quantity, 'quantity');
        if (quantity.lessThanOrEqualTo(0)) {
          throw new BadRequestException('quantity must be greater than zero');
        }

        const item = await tx.inventoryItem.findFirst({
          where: TenantPrisma.where(tenantId, { materialId: line.materialId }),
          include: { material: true },
        });

        if (!item) {
          throw new NotFoundException('Inventory item not found');
        }

        const unitCost = toDecimal(line.unitCost);
        const nextOnHand = this.toDecimal(item.onHand).plus(quantity);
        const averageCost = unitCost
          ? calculateWeightedAverageCost({
              currentOnHand: item.onHand,
              currentAverageCost: item.averageCost,
              inboundQuantity: quantity,
              inboundUnitCost: unitCost,
            })
          : item.averageCost;

        const updated = await tx.inventoryItem.update({
          where: { id: item.id },
          data: {
            onHand: nextOnHand,
            ...(unitCost ? { lastCost: unitCost, averageCost } : {}),
          },
          include: { material: true },
        });

        await tx.inventoryMovement.create({
          data: TenantPrisma.createData(tenantId, {
            materialId: line.materialId,
            inventoryItemId: item.id,
            reason: 'OPENING_BALANCE_IN',
            deltaOnHand: quantity,
            deltaReserved: new Prisma.Decimal(0),
            quantity,
            refType: 'OPENING_BALANCE',
            refId: null,
            unitCostSnapshot: unitCost,
            note: 'Opening balance',
          }),
        });

        created.push(await this.toInventoryView(tenantId, updated));
      }

      return created;
    });

    return { items: results };
  }

  async lowStock(tenantId: string) {
    const items = await this.list(tenantId);
    return items.filter(
      (item) =>
        item.effectiveMinStock !== null &&
        item.onHand <= item.effectiveMinStock,
    );
  }

  async getSuggestedSaleUnitPrice(
    tenantId: string,
    materialId: string,
    supplierId?: string,
  ) {
    const material = await this.prisma.material.findFirst({
      where: TenantPrisma.where(tenantId, { id: materialId }),
      include: { inventoryItem: true },
    });
    if (!material) {
      throw new NotFoundException('Material not found');
    }

    const [settings, supplierProduct] = await Promise.all([
      this.inventorySettingsResolver
        ? this.inventorySettingsResolver.resolveForMaterial(
            tenantId,
            materialId,
          )
        : Promise.resolve(null),
      supplierId
        ? this.prisma.supplierProduct.findFirst({
            where: TenantPrisma.where(tenantId, { materialId, supplierId }),
          })
        : Promise.resolve(null),
    ]);

    if (material.salePriceBase) {
      const taxPercent = settings?.taxPercent ?? null;
      return {
        materialId,
        supplierId: supplierId ?? null,
        suggestedSaleUnitPrice: decimalToNumber(material.salePriceBase),
        suggestedNetUnitPrice: decimalToNumber(material.salePriceBase),
        effectiveTaxPercent: decimalToNumber(taxPercent),
      };
    }

    const costBase =
      supplierProduct?.lastCost ??
      material.inventoryItem?.lastCost ??
      material.inventoryItem?.averageCost ??
      null;

    const suggested = calculateSuggestedSaleUnitPrice({
      costBase,
      marginPercent: settings?.marginPercent ?? null,
      taxPercent: settings?.taxPercent ?? null,
      discountPercent: settings?.discountPercent ?? null,
    });
    const suggestedNet = calculateSuggestedSaleUnitPriceNet({
      costBase,
      marginPercent: settings?.marginPercent ?? null,
      taxPercent: settings?.taxPercent ?? null,
      discountPercent: settings?.discountPercent ?? null,
    });

    return {
      materialId,
      supplierId: supplierId ?? null,
      suggestedSaleUnitPrice: decimalToNumber(suggested),
      suggestedNetUnitPrice: decimalToNumber(suggestedNet),
      effectiveTaxPercent: decimalToNumber(settings?.taxPercent ?? null),
    };
  }

  async listSupplierProducts(tenantId: string, materialId: string) {
    await this.ensureMaterial(tenantId, materialId);
    return this.prisma.supplierProduct.findMany({
      where: TenantPrisma.where(tenantId, { materialId }),
      include: { supplier: true },
      orderBy: [{ preferred: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  async listInventoryMovements(
    tenantId: string,
    materialId: string,
    limit = 50,
  ) {
    await this.ensureMaterial(tenantId, materialId);
    return this.prisma.inventoryMovement.findMany({
      where: TenantPrisma.where(tenantId, { materialId }),
      orderBy: { createdAt: 'asc' },
      take: limit,
      select: {
        id: true,
        reason: true,
        unitCostSnapshot: true,
        deltaOnHand: true,
        quantity: true,
        note: true,
        refType: true,
        createdAt: true,
      },
    });
  }

  async createSupplierProduct(
    tenantId: string,
    materialId: string,
    dto: CreateSupplierProductDto,
  ) {
    await this.ensureMaterial(tenantId, materialId);
    await this.ensureSupplier(tenantId, dto.supplierId);
    assertPercentRange(dto.lastDiscountPercent, 'lastDiscountPercent');
    assertNonNegativeAmount(dto.lastCost, 'lastCost');

    return this.prisma.$transaction(async (tx) => {
      if (dto.preferred) {
        await tx.supplierProduct.updateMany({
          where: TenantPrisma.where(tenantId, { materialId }),
          data: { preferred: false },
        });
      }

      return tx.supplierProduct.create({
        data: TenantPrisma.createData(tenantId, {
          materialId,
          supplierId: dto.supplierId,
          supplierReference: dto.supplierReference?.trim() || null,
          lastCost: toDecimal(dto.lastCost),
          lastDiscountPercent: toDecimal(dto.lastDiscountPercent),
          preferred: dto.preferred ?? false,
        }),
        include: { supplier: true },
      });
    });
  }

  async updateSupplierProduct(
    tenantId: string,
    materialId: string,
    supplierProductId: string,
    dto: UpdateSupplierProductDto,
  ) {
    await this.ensureMaterial(tenantId, materialId);
    assertPercentRange(dto.lastDiscountPercent, 'lastDiscountPercent');
    assertNonNegativeAmount(dto.lastCost, 'lastCost');

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.supplierProduct.findFirst({
        where: TenantPrisma.where(tenantId, {
          id: supplierProductId,
          materialId,
        }),
      });
      if (!current) {
        throw new NotFoundException('Supplier product not found');
      }

      if (dto.preferred) {
        await tx.supplierProduct.updateMany({
          where: TenantPrisma.where(tenantId, { materialId }),
          data: { preferred: false },
        });
      }

      return tx.supplierProduct.update({
        where: { id: current.id },
        data: {
          ...(dto.supplierReference !== undefined
            ? { supplierReference: dto.supplierReference?.trim() || null }
            : {}),
          ...(dto.lastCost !== undefined
            ? { lastCost: toDecimal(dto.lastCost) }
            : {}),
          ...(dto.lastDiscountPercent !== undefined
            ? { lastDiscountPercent: toDecimal(dto.lastDiscountPercent) }
            : {}),
          ...(dto.preferred !== undefined ? { preferred: dto.preferred } : {}),
        },
        include: { supplier: true },
      });
    });
  }

  async removeSupplierProduct(
    tenantId: string,
    materialId: string,
    supplierProductId: string,
  ) {
    await this.ensureMaterial(tenantId, materialId);
    const result = await this.prisma.supplierProduct.deleteMany({
      where: TenantPrisma.where(tenantId, {
        id: supplierProductId,
        materialId,
      }),
    });
    if (result.count === 0) {
      throw new NotFoundException('Supplier product not found');
    }
    return { success: true };
  }

  private async toInventoryView(tenantId: string, item: any) {
    const resolved = this.inventorySettingsResolver
      ? await this.inventorySettingsResolver.resolveForMaterial(
          tenantId,
          item.materialId,
        )
      : null;
    const preferredSupplier =
      item.material?.supplierProducts?.find(
        (candidate: any) => candidate.preferred,
      ) ??
      item.material?.supplierProducts?.[0] ??
      null;

    return {
      ...item,
      onHand: decimalToNumber(item.onHand),
      reserved: decimalToNumber(item.reserved),
      quantity: decimalToNumber(item.onHand),
      lastCost: decimalToNumber(item.lastCost),
      averageCost: decimalToNumber(item.averageCost),
      effectiveMinStock: decimalToNumber(resolved?.minStock ?? null),
      preferredSupplier: preferredSupplier
        ? {
            id: preferredSupplier.id,
            supplierId: preferredSupplier.supplierId,
            supplierName: preferredSupplier.supplier?.name ?? null,
            lastCost: decimalToNumber(preferredSupplier.lastCost),
            lastDiscountPercent: decimalToNumber(
              preferredSupplier.lastDiscountPercent,
            ),
            preferred: preferredSupplier.preferred,
          }
        : null,
    };
  }

  private validateStockTransition({
    reason,
    nextOnHand,
    nextReserved,
    allowNegativeStock,
  }: {
    reason: string;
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

  private validateTenantSettingsPayload(dto: UpdateTenantInventorySettingsDto) {
    assertPercentRange(dto.defaultTaxPercent, 'defaultTaxPercent');
    assertPercentRange(dto.defaultMarginPercent, 'defaultMarginPercent');
    assertPercentRange(dto.defaultDiscountPercent, 'defaultDiscountPercent');
    assertNonNegativeAmount(dto.defaultMinStock, 'defaultMinStock');
  }

  private validateScopeSettingsPayload(dto: UpdateInventoryScopeSettingsDto) {
    assertPercentRange(dto.taxPercent, 'taxPercent');
    assertPercentRange(dto.marginPercent, 'marginPercent');
    assertPercentRange(dto.discountPercent, 'discountPercent');
    assertNonNegativeAmount(dto.minStock, 'minStock');
  }

  private async ensureCategory(tenantId: string, id: string) {
    const category = await this.prisma.inventoryCategory.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true },
    });
    if (!category) {
      throw new NotFoundException('Inventory category not found');
    }
  }

  private async ensureSubcategory(tenantId: string, id: string) {
    const subcategory = await this.prisma.inventorySubcategory.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true },
    });
    if (!subcategory) {
      throw new NotFoundException('Inventory subcategory not found');
    }
  }

  private async ensureMaterial(tenantId: string, id: string) {
    const material = await this.prisma.material.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true },
    });
    if (!material) {
      throw new NotFoundException('Material not found');
    }
  }

  private async ensureSupplier(tenantId: string, id: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }
  }
}
