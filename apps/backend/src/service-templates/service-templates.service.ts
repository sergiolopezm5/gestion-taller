import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { requireDecimal, toDecimal } from '../common/utils/decimal.util';
import {
  assertPercentRange,
  assertXorValues,
} from '../inventory/lib/inventory-stock.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { duplicateName } from './lib/duplicate-name';
import { CreateServiceTemplateDto } from './dto/create-service-template.dto';
import { CreateServiceTemplateLaborDto } from './dto/create-service-template-labor.dto';
import { CreateServiceTemplatePartDto } from './dto/create-service-template-part.dto';
import { UpdateServiceTemplateDto } from './dto/update-service-template.dto';
import { UpdateServiceTemplateLaborDto } from './dto/update-service-template-labor.dto';
import { UpdateServiceTemplatePartDto } from './dto/update-service-template-part.dto';

@Injectable()
export class ServiceTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, archived?: 'true' | 'false' | 'all') {
    const prisma = this.prisma as any;
    return prisma.serviceTemplate.findMany({
      where: TenantPrisma.where(tenantId, this.resolveArchivedFilter(archived)),
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async create(tenantId: string, dto: CreateServiceTemplateDto) {
    const prisma = this.prisma as any;
    const template = await prisma.serviceTemplate.create({
      data: TenantPrisma.createData(tenantId, {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
      }),
    });

    return this.getById(tenantId, template.id);
  }

  async getById(tenantId: string, id: string) {
    const prisma = this.prisma as any;
    const template = await prisma.serviceTemplate.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: this.templateInclude(),
    });

    if (!template) {
      throw new NotFoundException('Service template not found');
    }

    return template;
  }

  async update(tenantId: string, id: string, dto: UpdateServiceTemplateDto) {
    await this.ensureTemplateExists(tenantId, id);

    const prisma = this.prisma as any;
    await prisma.serviceTemplate.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
      },
    });

    return this.getById(tenantId, id);
  }

  async duplicate(tenantId: string, id: string) {
    return this.prisma
      .$transaction(async (tx) => {
        const txDb = tx as any;
        const template = await txDb.serviceTemplate.findFirst({
          where: TenantPrisma.where(tenantId, { id }),
          include: this.templateInclude(),
        });

        if (!template) {
          throw new NotFoundException('Service template not found');
        }

        const duplicated = await txDb.serviceTemplate.create({
          data: TenantPrisma.createData(tenantId, {
            name: duplicateName(template.name),
            description: template.description,
            isArchived: false,
            archivedAt: null,
          }),
        });

        if (template.labors.length > 0) {
          await txDb.serviceTemplateLabor.createMany({
            data: template.labors.map((labor) =>
              TenantPrisma.createData(tenantId, {
                templateId: duplicated.id,
                name: labor.name,
                description: labor.description,
                estimatedMinutes: labor.estimatedMinutes,
                billedMinutes: labor.billedMinutes,
                rateSnapshot: labor.rateSnapshot,
                discountPercent: labor.discountPercent,
                discountAmount: labor.discountAmount,
              }),
            ),
          });
        }

        if (template.parts.length > 0) {
          await txDb.serviceTemplatePart.createMany({
            data: template.parts.map((part) =>
              TenantPrisma.createData(tenantId, {
                templateId: duplicated.id,
                isPlaceholder: part.isPlaceholder,
                inventoryItemId: part.inventoryItemId,
                placeholderLabel: part.placeholderLabel,
                placeholderCategory: part.placeholderCategory,
                placeholderRequired: part.placeholderRequired,
                nameSnapshot: part.nameSnapshot,
                referenceSnapshot: part.referenceSnapshot,
                quantity: part.quantity,
                unit: part.unit,
                unitPriceSnapshot: part.unitPriceSnapshot,
                discountAmount: part.discountAmount,
              }),
            ),
          });
        }

        return { id: duplicated.id };
      })
      .then(({ id: duplicatedId }) => this.getById(tenantId, duplicatedId));
  }

  async archive(tenantId: string, id: string) {
    await this.ensureTemplateExists(tenantId, id);

    const prisma = this.prisma as any;
    await prisma.serviceTemplate.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: { isArchived: true, archivedAt: new Date() },
    });

    return this.getById(tenantId, id);
  }

  async unarchive(tenantId: string, id: string) {
    await this.ensureTemplateExists(tenantId, id);

    const prisma = this.prisma as any;
    await prisma.serviceTemplate.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: { isArchived: false, archivedAt: null },
    });

    return this.getById(tenantId, id);
  }

  async remove(tenantId: string, id: string) {
    await this.ensureTemplateExists(tenantId, id);

    const prisma = this.prisma as any;
    await prisma.serviceTemplate.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });

    return { success: true };
  }

  async createLabor(
    tenantId: string,
    templateId: string,
    dto: CreateServiceTemplateLaborDto,
  ) {
    await this.ensureTemplateExists(tenantId, templateId);

    const pricing = this.resolveLaborDiscount({
      billedMinutes: dto.billedMinutes,
      rateSnapshot: dto.rateSnapshot,
      discountPercent: dto.discountPercent,
      discountAmount: dto.discountAmount,
    });
    const prisma = this.prisma as any;
    return prisma.serviceTemplateLabor.create({
      data: TenantPrisma.createData(tenantId, {
        templateId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        estimatedMinutes: dto.estimatedMinutes ?? null,
        billedMinutes: dto.billedMinutes ?? null,
        rateSnapshot: toDecimal(dto.rateSnapshot),
        discountPercent: pricing.discountPercent,
        discountAmount: pricing.discountAmount,
      }),
    });
  }

  async updateLabor(
    tenantId: string,
    templateId: string,
    laborId: string,
    dto: UpdateServiceTemplateLaborDto,
  ) {
    const currentLabor = await this.ensureLaborBelongsToTemplate(
      tenantId,
      templateId,
      laborId,
    );
    const shouldRecalculateDiscount =
      dto.billedMinutes !== undefined ||
      dto.rateSnapshot !== undefined ||
      dto.discountPercent !== undefined ||
      dto.discountAmount !== undefined;
    const pricing = shouldRecalculateDiscount
      ? this.resolveLaborDiscount({
          billedMinutes:
            dto.billedMinutes !== undefined
              ? dto.billedMinutes
              : currentLabor.billedMinutes,
          rateSnapshot:
            dto.rateSnapshot !== undefined
              ? dto.rateSnapshot
              : currentLabor.rateSnapshot,
          discountPercent:
            dto.discountPercent !== undefined
              ? dto.discountPercent
              : dto.discountAmount !== undefined
                ? null
                : currentLabor.discountPercent,
          discountAmount:
            dto.discountAmount !== undefined
              ? dto.discountAmount
              : dto.discountPercent !== undefined
                ? null
                : currentLabor.discountPercent !== null
                  ? null
                  : currentLabor.discountAmount,
        })
      : null;

    const prisma = this.prisma as any;
    await prisma.serviceTemplateLabor.updateMany({
      where: TenantPrisma.where(tenantId, { id: laborId, templateId }),
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.estimatedMinutes !== undefined
          ? { estimatedMinutes: dto.estimatedMinutes ?? null }
          : {}),
        ...(dto.billedMinutes !== undefined
          ? { billedMinutes: dto.billedMinutes ?? null }
          : {}),
        ...(dto.rateSnapshot !== undefined
          ? { rateSnapshot: toDecimal(dto.rateSnapshot) }
          : {}),
        ...(pricing
          ? {
              discountPercent: pricing.discountPercent,
              discountAmount: pricing.discountAmount,
            }
          : {}),
      },
    });

    return prisma.serviceTemplateLabor.findFirst({
      where: TenantPrisma.where(tenantId, { id: laborId, templateId }),
    });
  }

  async removeLabor(tenantId: string, templateId: string, laborId: string) {
    await this.ensureLaborBelongsToTemplate(tenantId, templateId, laborId);

    const prisma = this.prisma as any;
    await prisma.serviceTemplateLabor.deleteMany({
      where: TenantPrisma.where(tenantId, { id: laborId, templateId }),
    });

    return { success: true };
  }

  async createPart(
    tenantId: string,
    templateId: string,
    dto: CreateServiceTemplatePartDto,
  ) {
    await this.ensureTemplateExists(tenantId, templateId);

    const data = await this.buildTemplatePartData(tenantId, dto);
    const prisma = this.prisma as any;
    return prisma.serviceTemplatePart.create({
      data: TenantPrisma.createData(tenantId, {
        templateId,
        ...data,
      }),
    });
  }

  async updatePart(
    tenantId: string,
    templateId: string,
    partId: string,
    dto: UpdateServiceTemplatePartDto,
  ) {
    const currentPart = await this.ensurePartBelongsToTemplate(
      tenantId,
      templateId,
      partId,
    );
    const merged = {
      isPlaceholder: dto.isPlaceholder ?? currentPart.isPlaceholder,
      inventoryItemId:
        dto.inventoryItemId !== undefined
          ? dto.inventoryItemId
          : currentPart.inventoryItemId,
      placeholderLabel:
        dto.placeholderLabel !== undefined
          ? dto.placeholderLabel
          : currentPart.placeholderLabel,
      placeholderCategory:
        dto.placeholderCategory !== undefined
          ? dto.placeholderCategory
          : currentPart.placeholderCategory,
      placeholderRequired:
        dto.placeholderRequired !== undefined
          ? dto.placeholderRequired
          : currentPart.placeholderRequired,
      nameSnapshot: dto.nameSnapshot ?? currentPart.nameSnapshot,
      referenceSnapshot:
        dto.referenceSnapshot !== undefined
          ? dto.referenceSnapshot
          : currentPart.referenceSnapshot,
      quantity: dto.quantity ?? currentPart.quantity,
      unit: dto.unit !== undefined ? dto.unit : currentPart.unit,
      unitPriceSnapshot:
        dto.unitPriceSnapshot !== undefined
          ? dto.unitPriceSnapshot
          : currentPart.unitPriceSnapshot,
      discountAmount:
        dto.discountAmount !== undefined
          ? dto.discountAmount
          : currentPart.discountAmount,
    };

    const data = await this.buildTemplatePartData(tenantId, merged, true);

    const prisma = this.prisma as any;
    await prisma.serviceTemplatePart.updateMany({
      where: TenantPrisma.where(tenantId, { id: partId, templateId }),
      data,
    });

    return prisma.serviceTemplatePart.findFirst({
      where: TenantPrisma.where(tenantId, { id: partId, templateId }),
    });
  }

  async removePart(tenantId: string, templateId: string, partId: string) {
    await this.ensurePartBelongsToTemplate(tenantId, templateId, partId);

    const prisma = this.prisma as any;
    await prisma.serviceTemplatePart.deleteMany({
      where: TenantPrisma.where(tenantId, { id: partId, templateId }),
    });

    return { success: true };
  }

  private templateInclude() {
    return {
      labors: { orderBy: [{ createdAt: 'asc' }] },
      parts: {
        orderBy: [{ createdAt: 'asc' }],
        include: {
          inventoryItem: {
            select: {
              id: true,
              onHand: true,
              reserved: true,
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
          },
        },
      },
    };
  }

  private resolveArchivedFilter(archived?: 'true' | 'false' | 'all') {
    if (archived === 'all') return {};
    return { isArchived: archived === 'true' };
  }

  private async ensureTemplateExists(tenantId: string, templateId: string) {
    const prisma = this.prisma as any;
    const template = await prisma.serviceTemplate.findFirst({
      where: TenantPrisma.where(tenantId, { id: templateId }),
      select: { id: true },
    });

    if (!template) {
      throw new NotFoundException('Service template not found');
    }

    return template;
  }

  private async ensureLaborBelongsToTemplate(
    tenantId: string,
    templateId: string,
    laborId: string,
  ) {
    await this.ensureTemplateExists(tenantId, templateId);

    const prisma = this.prisma as any;
    const labor = await prisma.serviceTemplateLabor.findFirst({
      where: TenantPrisma.where(tenantId, { id: laborId, templateId }),
    });

    if (!labor) {
      throw new NotFoundException('Service template labor not found');
    }

    return labor;
  }

  private async ensurePartBelongsToTemplate(
    tenantId: string,
    templateId: string,
    partId: string,
  ) {
    await this.ensureTemplateExists(tenantId, templateId);

    const prisma = this.prisma as any;
    const part = await prisma.serviceTemplatePart.findFirst({
      where: TenantPrisma.where(tenantId, { id: partId, templateId }),
    });

    if (!part) {
      throw new NotFoundException('Service template part not found');
    }

    return part;
  }

  private async buildTemplatePartData(
    tenantId: string,
    dto: {
      isPlaceholder: boolean;
      inventoryItemId?: string | null;
      placeholderLabel?: string | null;
      placeholderCategory?: string | null;
      placeholderRequired?: boolean;
      nameSnapshot: string;
      referenceSnapshot?: string | null;
      quantity: string | Prisma.Decimal;
      unit?: string | null;
      unitPriceSnapshot?: string | Prisma.Decimal | null;
      discountAmount?: string | Prisma.Decimal | null;
    },
    allowManualSnapshot = false,
  ) {
    const quantity = requireDecimal(dto.quantity, 'quantity');
    if (quantity.lessThanOrEqualTo(0)) {
      throw new BadRequestException('quantity must be greater than zero');
    }

    const discountAmount = this.normalizeDiscount(dto.discountAmount);
    const inventoryItemId = dto.inventoryItemId?.trim() || null;
    const isPlaceholder = dto.isPlaceholder;
    let placeholderLabel = dto.placeholderLabel?.trim() || null;
    let placeholderCategory = dto.placeholderCategory?.trim() || null;
    let placeholderRequired = dto.placeholderRequired ?? true;
    let nameSnapshot = dto.nameSnapshot.trim();
    let referenceSnapshot = dto.referenceSnapshot?.trim() || null;
    let unit = dto.unit?.trim() || null;

    if (isPlaceholder) {
      if (inventoryItemId) {
        throw new BadRequestException(
          'inventoryItemId must be empty when isPlaceholder is true',
        );
      }
      if (!placeholderLabel) {
        throw new BadRequestException(
          'placeholderLabel is required when isPlaceholder is true',
        );
      }
      nameSnapshot = nameSnapshot || placeholderLabel;
    } else if (inventoryItemId) {
      const inventoryItem = await this.prisma.inventoryItem.findFirst({
        where: TenantPrisma.where(tenantId, { id: inventoryItemId }),
        include: {
          material: {
            select: {
              sku: true,
              name: true,
              unit: true,
            },
          },
        },
      });

      if (!inventoryItem) {
        throw new NotFoundException('Inventory item not found');
      }

      nameSnapshot = inventoryItem.material.name;
      referenceSnapshot = inventoryItem.material.sku ?? null;
      unit = inventoryItem.material.unit;
      placeholderLabel = null;
      placeholderCategory = null;
      placeholderRequired = true;
    } else if (!allowManualSnapshot) {
      throw new BadRequestException(
        'inventoryItemId is required when isPlaceholder is false',
      );
    }

    const unitPriceSnapshot = toDecimal(dto.unitPriceSnapshot);

    return {
      isPlaceholder,
      inventoryItemId,
      placeholderLabel,
      placeholderCategory,
      placeholderRequired,
      nameSnapshot,
      referenceSnapshot,
      quantity,
      unit,
      unitPriceSnapshot,
      discountAmount,
    };
  }

  private normalizeDiscount(value?: string | number | Prisma.Decimal | null) {
    const discount = toDecimal(value) ?? new Prisma.Decimal(0);
    if (discount.lessThan(0)) {
      throw new BadRequestException('discountAmount cannot be negative');
    }
    return discount;
  }

  private resolveLaborDiscount({
    billedMinutes,
    rateSnapshot,
    discountPercent,
    discountAmount,
  }: {
    billedMinutes: number | null | undefined;
    rateSnapshot: Prisma.Decimal | string | number | null | undefined;
    discountPercent: Prisma.Decimal | string | number | null | undefined;
    discountAmount: Prisma.Decimal | string | number | null | undefined;
  }) {
    assertPercentRange(discountPercent, 'discountPercent');
    assertXorValues(
      discountPercent,
      discountAmount,
      'discountPercent',
      'discountAmount',
    );

    const rate = toDecimal(rateSnapshot);
    const amount = this.normalizeDiscount(discountAmount);
    if (!rate || billedMinutes === null || billedMinutes === undefined) {
      return {
        discountPercent: toDecimal(discountPercent),
        discountAmount: amount,
      };
    }

    const base = new Prisma.Decimal(billedMinutes).div(60).mul(rate);
    let percent = toDecimal(discountPercent);
    if (!percent && discountAmount !== null && discountAmount !== undefined) {
      percent = base.greaterThan(0)
        ? Prisma.Decimal.min(
            new Prisma.Decimal(100),
            amount.div(base).mul(100),
          ).toDecimalPlaces(2)
        : null;
    }

    return {
      discountPercent: percent,
      discountAmount: base
        .mul(percent ?? new Prisma.Decimal(0))
        .div(100)
        .toDecimalPlaces(2),
    };
  }
}
