import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, WorkOrderPartStockEffect } from '@prisma/client';
import {
  decimalIsZero,
  decimalMinZero,
  decimalToNumber,
  requireDecimal,
  toDecimal,
} from '../common/utils/decimal.util';
import { calculateSuggestedSaleUnitPriceNet } from '../inventory/lib/inventory-pricing.util';
import { InventorySettingsResolverService } from '../inventory/lib/inventory-settings-resolver.service';
import {
  assertNonNegativeAmount,
  assertPercentRange,
  assertXorValues,
} from '../inventory/lib/inventory-stock.util';
import { normalizeTags } from '../common/utils/tags.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { WorkOrderTagColorKey } from '../work-orders/dto/update-work-order-tags.dto';
import { CreateWorkOrderPartDto } from './dto/create-work-order-part.dto';
import { ReorderWorkOrderPartsDto } from './dto/reorder-work-order-parts.dto';
import { UpdateWorkOrderPartDto } from './dto/update-work-order-part.dto';
import { assertWorkOrderEditable } from '../work-orders/lib/work-order-edit-guard';
import { resolveLineServiceId } from '../work-order-services/lib/default-service';

@Injectable()
export class WorkOrderPartsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly inventorySettingsResolver: InventorySettingsResolverService,
  ) {}

  async listByWorkOrder(tenantId: string, workOrderId: string) {
    await this.ensureWorkOrderExists(tenantId, workOrderId);

    return this.prisma.workOrderPart.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      include: {
        service: {
          select: { id: true, name: true, status: true, position: true },
        },
        labor: {
          select: { id: true, name: true, status: true, mechanicId: true },
        },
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
      orderBy: [
        { service: { position: 'asc' } },
        { position: 'asc' },
        { createdAt: 'asc' },
      ],
    });
  }

  async create(
    tenantId: string,
    workOrderId: string,
    dto: CreateWorkOrderPartDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertWorkOrderEditable(tx, tenantId, workOrderId);

      const quantity = requireDecimal(dto.quantity, 'quantity');
      if (quantity.lessThanOrEqualTo(0)) {
        throw new BadRequestException('quantity must be greater than zero');
      }

      const validatedLinks = await this.validatePartLinks({
        tenantId,
        workOrderId,
        serviceId: dto.serviceId ?? null,
        laborId: dto.laborId ?? null,
        tx,
      });

      const unitPriceSnapshot = toDecimal(dto.unitPriceSnapshot);
      const discountAmount =
        toDecimal(dto.discountAmount) ?? new Prisma.Decimal(0);
      const saleUnitPriceSnapshotInput =
        toDecimal(dto.saleUnitPriceSnapshot) ?? unitPriceSnapshot;
      const saleDiscountAmountInput =
        toDecimal(dto.saleDiscountAmount) ?? discountAmount;
      const saleDiscountPercentInput = toDecimal(dto.saleDiscountPercent);
      const costSnapshotInput = toDecimal(dto.costSnapshot);
      const supplierDiscountSnapshotInput = toDecimal(
        dto.supplierDiscountSnapshotPercent,
      );
      if (discountAmount.lessThan(0)) {
        throw new BadRequestException('discountAmount cannot be negative');
      }
      assertNonNegativeAmount(dto.costSnapshot, 'costSnapshot');
      assertNonNegativeAmount(dto.saleDiscountAmount, 'saleDiscountAmount');
      assertPercentRange(dto.saleDiscountPercent, 'saleDiscountPercent');
      assertPercentRange(
        dto.supplierDiscountSnapshotPercent,
        'supplierDiscountSnapshotPercent',
      );
      assertXorValues(
        dto.saleDiscountPercent,
        dto.saleDiscountAmount ?? dto.discountAmount,
        'saleDiscountPercent',
        'saleDiscountAmount',
      );

      let inventoryItemId: string | null = null;
      let inventoryMovementId: string | null = null;
      let materialId: string | null = null;
      let supplierIdSnapshot = dto.supplierIdSnapshot?.trim() || null;
      const isPlaceholder = dto.isPlaceholder ?? false;
      let nameSnapshot = dto.nameSnapshot?.trim();
      let referenceSnapshot = dto.referenceSnapshot?.trim() || null;
      const placeholderLabel = dto.placeholderLabel?.trim() || null;
      const placeholderCategory = dto.placeholderCategory?.trim() || null;
      const placeholderRequired = dto.placeholderRequired ?? true;
      let unit = dto.unit?.trim() || null;
      let stockEffect = dto.stockEffect ?? WorkOrderPartStockEffect.NONE;
      let costSnapshot = costSnapshotInput;
      let supplierDiscountSnapshotPercent = supplierDiscountSnapshotInput;
      let saleUnitPriceSnapshot = saleUnitPriceSnapshotInput;
      let saleDiscountPercent = saleDiscountPercentInput;
      let saleDiscountAmount = saleDiscountAmountInput;

      if (isPlaceholder && dto.inventoryItemId) {
        throw new BadRequestException(
          'inventoryItemId must be empty when isPlaceholder is true',
        );
      }

      if (isPlaceholder && !placeholderLabel) {
        throw new BadRequestException(
          'placeholderLabel is required when isPlaceholder is true',
        );
      }

      if (dto.inventoryItemId) {
        const inventoryItem = await this.getInventoryItemWithMaterial(
          tenantId,
          dto.inventoryItemId,
          tx,
        );
        materialId = inventoryItem.materialId;
        const allowNegativeStock = await this.getAllowNegativeStock(
          tenantId,
          tx,
        );
        const nextOnHand = this.toDec(inventoryItem.onHand).minus(quantity);

        if (!allowNegativeStock && nextOnHand.lessThan(0)) {
          throw new BadRequestException('Not enough stock to add this part');
        }

        await tx.inventoryItem.update({
          where: { id: inventoryItem.id },
          data: {
            onHand: nextOnHand,
          },
        });

        const movement = await tx.inventoryMovement.create({
          data: TenantPrisma.createData(tenantId, {
            materialId: inventoryItem.materialId,
            inventoryItemId: inventoryItem.id,
            reason: 'WORKORDER_CONSUME',
            deltaOnHand: quantity.negated(),
            deltaReserved: new Prisma.Decimal(0),
            note: `WO ${workOrderId} create part`,
          }),
        });

        inventoryItemId = inventoryItem.id;
        inventoryMovementId = movement.id;
        nameSnapshot = inventoryItem.material.name;
        referenceSnapshot = inventoryItem.material.sku ?? null;
        unit = inventoryItem.material.unit ?? null;
        stockEffect = WorkOrderPartStockEffect.CONSUME;

        if (supplierIdSnapshot) {
          const supplierProduct = await tx.supplierProduct.findFirst({
            where: TenantPrisma.where(tenantId, {
              supplierId: supplierIdSnapshot,
              materialId: inventoryItem.materialId,
            }),
          });
          if (!supplierProduct) {
            throw new BadRequestException(
              'Selected supplier is not linked to this material',
            );
          }
          if (!costSnapshot) {
            costSnapshot = supplierProduct.lastCost;
          }
          if (!supplierDiscountSnapshotPercent) {
            supplierDiscountSnapshotPercent =
              supplierProduct.lastDiscountPercent;
          }
        } else {
          supplierIdSnapshot = null;
        }

        if (!costSnapshot) {
          costSnapshot =
            inventoryItem.lastCost ?? inventoryItem.averageCost ?? null;
        }

        if (!saleUnitPriceSnapshot) {
          saleUnitPriceSnapshot = await this.getSuggestedSalePrice(
            tenantId,
            inventoryItem.materialId,
            supplierIdSnapshot,
            tx,
          );
        }
      } else {
        if (!nameSnapshot && isPlaceholder) {
          nameSnapshot = placeholderLabel!;
        }
        if (!nameSnapshot) {
          throw new BadRequestException(
            'nameSnapshot is required when inventoryItemId is not provided',
          );
        }
        stockEffect = WorkOrderPartStockEffect.NONE;
      }

      const salePricing = this.resolvePartSalePricing({
        quantity,
        unitPriceSnapshot: saleUnitPriceSnapshot,
        discountPercent: saleDiscountPercent,
        discountAmount:
          saleDiscountPercent !== null ? null : saleDiscountAmount,
      });
      saleDiscountPercent = salePricing.discountPercent;
      saleDiscountAmount = salePricing.discountAmount;
      const tags = normalizeTags(dto.tags);
      const tagColors = this.normalizeTagColorsMap(dto.tagColors, tags);
      const nextPosition =
        dto.position ??
        (await tx.workOrderPart.count({
          where: TenantPrisma.where(tenantId, {
            workOrderId,
            serviceId: validatedLinks.serviceId,
          }),
        }));

      return tx.workOrderPart.create({
        data: TenantPrisma.createData(tenantId, {
          workOrderId,
          serviceId: validatedLinks.serviceId,
          laborId: validatedLinks.laborId,
          position: nextPosition,
          inventoryItemId,
          materialId,
          inventoryMovementId,
          isPlaceholder,
          placeholderLabel: isPlaceholder ? placeholderLabel : null,
          placeholderCategory: isPlaceholder ? placeholderCategory : null,
          placeholderRequired,
          nameSnapshot: nameSnapshot!.trim(),
          referenceSnapshot,
          unit,
          quantity,
          unitPriceSnapshot: saleUnitPriceSnapshot,
          discountAmount: saleDiscountAmount,
          subtotalSnapshot: salePricing.subtotal,
          supplierIdSnapshot,
          costSnapshot,
          supplierDiscountSnapshotPercent,
          saleUnitPriceSnapshot,
          saleDiscountPercent,
          saleDiscountAmount,
          tags,
          tagColors,
          stockEffect,
        }),
        include: this.partInclude(),
      });
    });
  }

  async update(
    tenantId: string,
    workOrderId: string,
    partId: string,
    dto: UpdateWorkOrderPartDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertWorkOrderEditable(tx, tenantId, workOrderId);

      const part = (await tx.workOrderPart.findFirst({
        where: TenantPrisma.where(tenantId, { id: partId, workOrderId }),
      })) as any;
      if (!part) throw new NotFoundException('Work order part not found');

      const nextServiceId =
        dto.serviceId !== undefined ? dto.serviceId || null : part.serviceId;
      const nextLaborId =
        dto.laborId !== undefined ? dto.laborId || null : part.laborId;

      const validatedLinks = await this.validatePartLinks({
        tenantId,
        workOrderId,
        serviceId: nextServiceId,
        laborId: nextLaborId,
        tx,
      });

      const nextQuantity =
        dto.quantity !== undefined
          ? requireDecimal(dto.quantity, 'quantity')
          : this.toDec(part.quantity);
      if (nextQuantity.lessThanOrEqualTo(0)) {
        throw new BadRequestException('quantity must be greater than zero');
      }

      const nextUnitPrice =
        dto.saleUnitPriceSnapshot !== undefined ||
        dto.unitPriceSnapshot !== undefined
          ? (toDecimal(dto.saleUnitPriceSnapshot) ??
            toDecimal(dto.unitPriceSnapshot))
          : this.toDecOrNull(part.unitPriceSnapshot);
      const nextDiscountAmount =
        dto.saleDiscountAmount !== undefined || dto.discountAmount !== undefined
          ? (toDecimal(dto.saleDiscountAmount) ??
            toDecimal(dto.discountAmount) ??
            new Prisma.Decimal(0))
          : (this.toDecOrNull(part.discountAmount) ?? new Prisma.Decimal(0));
      const nextSaleDiscountPercent =
        dto.saleDiscountPercent !== undefined
          ? toDecimal(dto.saleDiscountPercent)
          : dto.saleDiscountAmount !== undefined ||
              dto.discountAmount !== undefined
            ? null
            : this.toDecOrNull(part.saleDiscountPercent);
      const nextCostSnapshot =
        dto.costSnapshot !== undefined
          ? toDecimal(dto.costSnapshot)
          : this.toDecOrNull(part.costSnapshot);
      const nextSupplierDiscountSnapshotPercent =
        dto.supplierDiscountSnapshotPercent !== undefined
          ? toDecimal(dto.supplierDiscountSnapshotPercent)
          : this.toDecOrNull(part.supplierDiscountSnapshotPercent);

      if (nextDiscountAmount.lessThan(0)) {
        throw new BadRequestException('discountAmount cannot be negative');
      }
      assertNonNegativeAmount(dto.costSnapshot, 'costSnapshot');
      assertNonNegativeAmount(dto.saleDiscountAmount, 'saleDiscountAmount');
      assertPercentRange(dto.saleDiscountPercent, 'saleDiscountPercent');
      assertPercentRange(
        dto.supplierDiscountSnapshotPercent,
        'supplierDiscountSnapshotPercent',
      );
      assertXorValues(
        dto.saleDiscountPercent,
        dto.saleDiscountAmount ?? dto.discountAmount,
        'saleDiscountPercent',
        'saleDiscountAmount',
      );

      let nextInventoryMovementId = part.inventoryMovementId;
      let nextInventoryItemId: string | null = part.inventoryItemId;
      let nextMaterialId: string | null = part.materialId;
      let nextStockEffect: WorkOrderPartStockEffect = part.stockEffect;
      let switchedNameSnapshot: string | undefined;
      let switchedReferenceSnapshot: string | null | undefined;
      let switchedUnit: string | null | undefined;

      const requestedInventoryItemId =
        dto.inventoryItemId !== undefined
          ? dto.inventoryItemId || null
          : part.inventoryItemId;
      const inventoryItemChanged =
        dto.inventoryItemId !== undefined &&
        requestedInventoryItemId !== part.inventoryItemId;

      const nextIsPlaceholder =
        dto.isPlaceholder !== undefined
          ? dto.isPlaceholder
          : part.isPlaceholder;

      if (
        nextIsPlaceholder &&
        (part.inventoryItemId || requestedInventoryItemId)
      ) {
        throw new BadRequestException(
          'Cannot mark an inventory-backed part as placeholder',
        );
      }

      const nextPlaceholderLabel =
        dto.placeholderLabel !== undefined
          ? dto.placeholderLabel?.trim() || null
          : part.placeholderLabel;

      if (nextIsPlaceholder && !nextPlaceholderLabel) {
        throw new BadRequestException(
          'placeholderLabel is required when isPlaceholder is true',
        );
      }

      if (inventoryItemChanged) {
        // Material switched: fully revert the stock consumed by the old item, then consume the new one.
        if (part.inventoryItemId && part.stockEffect === 'CONSUME') {
          const previousItem = await tx.inventoryItem.findFirst({
            where: TenantPrisma.where(tenantId, { id: part.inventoryItemId }),
          });
          if (!previousItem)
            throw new NotFoundException('Inventory item not found');
          const previousQty = this.toDec(part.quantity);
          await tx.inventoryItem.update({
            where: { id: previousItem.id },
            data: { onHand: this.toDec(previousItem.onHand).plus(previousQty) },
          });
          await tx.inventoryMovement.create({
            data: TenantPrisma.createData(tenantId, {
              materialId: previousItem.materialId,
              inventoryItemId: previousItem.id,
              reason: 'WORKORDER_REVERT',
              deltaOnHand: previousQty,
              deltaReserved: new Prisma.Decimal(0),
              note: `WO ${workOrderId} switch material part ${part.id}`,
            }),
          });
        }

        if (requestedInventoryItemId) {
          const newItem = await this.getInventoryItemWithMaterial(
            tenantId,
            requestedInventoryItemId,
            tx,
          );
          const allowNegativeStock = await this.getAllowNegativeStock(
            tenantId,
            tx,
          );
          const newOnHand = this.toDec(newItem.onHand).minus(nextQuantity);
          if (!allowNegativeStock && newOnHand.lessThan(0)) {
            throw new BadRequestException(
              'Not enough stock to switch to this material',
            );
          }
          await tx.inventoryItem.update({
            where: { id: newItem.id },
            data: { onHand: newOnHand },
          });
          const movement = await tx.inventoryMovement.create({
            data: TenantPrisma.createData(tenantId, {
              materialId: newItem.materialId,
              inventoryItemId: newItem.id,
              reason: 'WORKORDER_CONSUME',
              deltaOnHand: nextQuantity.negated(),
              deltaReserved: new Prisma.Decimal(0),
              note: `WO ${workOrderId} switch material part ${part.id}`,
            }),
          });
          nextInventoryItemId = newItem.id;
          nextMaterialId = newItem.materialId;
          nextInventoryMovementId = movement.id;
          nextStockEffect = WorkOrderPartStockEffect.CONSUME;
          switchedNameSnapshot = newItem.material.name;
          switchedReferenceSnapshot = newItem.material.sku ?? null;
          switchedUnit = newItem.material.unit ?? null;
        } else {
          // Switched to a non-inventoried (temporary) material.
          nextInventoryItemId = null;
          nextMaterialId = null;
          nextInventoryMovementId = null;
          nextStockEffect = WorkOrderPartStockEffect.NONE;
        }
      } else if (part.inventoryItemId) {
        const currentQuantity = this.toDec(part.quantity);
        const delta = nextQuantity.minus(currentQuantity);
        if (!decimalIsZero(delta)) {
          const inventoryItem = await tx.inventoryItem.findFirst({
            where: TenantPrisma.where(tenantId, { id: part.inventoryItemId }),
            include: { material: { select: { id: true } } },
          });
          if (!inventoryItem)
            throw new NotFoundException('Inventory item not found');

          const allowNegativeStock = await this.getAllowNegativeStock(
            tenantId,
            tx,
          );
          const currentOnHand = this.toDec(inventoryItem.onHand);
          let nextOnHand = currentOnHand;
          let reason: 'WORKORDER_CONSUME' | 'WORKORDER_REVERT';
          let movementDeltaOnHand: Prisma.Decimal;

          if (delta.greaterThan(0)) {
            nextOnHand = currentOnHand.minus(delta);
            if (!allowNegativeStock && nextOnHand.lessThan(0)) {
              throw new BadRequestException(
                'Not enough stock to increase this part quantity',
              );
            }
            reason = 'WORKORDER_CONSUME';
            movementDeltaOnHand = delta.negated();
          } else {
            const revertQty = delta.abs();
            nextOnHand = currentOnHand.plus(revertQty);
            reason = 'WORKORDER_REVERT';
            movementDeltaOnHand = revertQty;
          }

          await tx.inventoryItem.update({
            where: { id: inventoryItem.id },
            data: { onHand: nextOnHand },
          });

          const movement = await tx.inventoryMovement.create({
            data: TenantPrisma.createData(tenantId, {
              materialId: inventoryItem.materialId,
              inventoryItemId: inventoryItem.id,
              reason,
              deltaOnHand: movementDeltaOnHand,
              deltaReserved: new Prisma.Decimal(0),
              note: `WO ${workOrderId} update part ${part.id}`,
            }),
          });

          if (!nextInventoryMovementId) {
            nextInventoryMovementId = movement.id;
          }
        }
      }

      const shouldRecalculateSale =
        dto.quantity !== undefined ||
        dto.saleUnitPriceSnapshot !== undefined ||
        dto.unitPriceSnapshot !== undefined ||
        dto.saleDiscountPercent !== undefined ||
        dto.saleDiscountAmount !== undefined ||
        dto.discountAmount !== undefined;
      const salePricing = shouldRecalculateSale
        ? this.resolvePartSalePricing({
            quantity: nextQuantity,
            unitPriceSnapshot: nextUnitPrice,
            discountPercent: nextSaleDiscountPercent,
            discountAmount:
              nextSaleDiscountPercent !== null ? null : nextDiscountAmount,
          })
        : null;
      const subtotalSnapshot = salePricing?.subtotal ?? part.subtotalSnapshot;
      const hasScopeChange = validatedLinks.serviceId !== part.serviceId;
      const nextPosition = hasScopeChange
        ? await tx.workOrderPart.count({
            where: TenantPrisma.where(tenantId, {
              workOrderId,
              serviceId: validatedLinks.serviceId,
            }),
          })
        : (dto.position ?? part.position);

      const nextTags =
        dto.tags !== undefined ? normalizeTags(dto.tags) : part.tags;
      const nextTagColors =
        dto.tags !== undefined || dto.tagColors !== undefined
          ? this.normalizeTagColorsMap(
              dto.tagColors !== undefined
                ? dto.tagColors
                : this.normalizeTagColorsMap(part.tagColors, part.tags),
              nextTags,
            )
          : undefined;

      await tx.workOrderPart.updateMany({
        where: TenantPrisma.where(tenantId, { id: partId, workOrderId }),
        data: {
          serviceId: validatedLinks.serviceId,
          laborId: validatedLinks.laborId,
          position: nextPosition,
          ...(dto.isPlaceholder !== undefined
            ? { isPlaceholder: nextIsPlaceholder }
            : {}),
          ...(dto.placeholderLabel !== undefined ||
          dto.isPlaceholder !== undefined
            ? {
                placeholderLabel: nextIsPlaceholder
                  ? nextPlaceholderLabel
                  : null,
              }
            : {}),
          ...(dto.placeholderCategory !== undefined ||
          dto.isPlaceholder !== undefined
            ? {
                placeholderCategory: nextIsPlaceholder
                  ? dto.placeholderCategory?.trim() || null
                  : null,
              }
            : {}),
          ...(dto.placeholderRequired !== undefined ||
          dto.isPlaceholder !== undefined
            ? {
                placeholderRequired: nextIsPlaceholder
                  ? (dto.placeholderRequired ?? part.placeholderRequired)
                  : true,
              }
            : {}),
          ...(dto.nameSnapshot !== undefined
            ? { nameSnapshot: dto.nameSnapshot.trim() }
            : {}),
          ...(dto.referenceSnapshot !== undefined
            ? { referenceSnapshot: dto.referenceSnapshot?.trim() || null }
            : {}),
          ...(dto.unit !== undefined ? { unit: dto.unit?.trim() || null } : {}),
          ...(inventoryItemChanged
            ? {
                inventoryItemId: nextInventoryItemId,
                materialId: nextMaterialId,
                stockEffect: nextStockEffect,
              }
            : {}),
          ...(switchedNameSnapshot !== undefined
            ? { nameSnapshot: switchedNameSnapshot }
            : {}),
          ...(switchedReferenceSnapshot !== undefined
            ? { referenceSnapshot: switchedReferenceSnapshot }
            : {}),
          ...(switchedUnit !== undefined ? { unit: switchedUnit } : {}),
          quantity: nextQuantity,
          unitPriceSnapshot: nextUnitPrice,
          discountAmount: salePricing?.discountAmount ?? nextDiscountAmount,
          subtotalSnapshot,
          ...(dto.supplierIdSnapshot !== undefined
            ? { supplierIdSnapshot: dto.supplierIdSnapshot?.trim() || null }
            : {}),
          ...(dto.costSnapshot !== undefined
            ? { costSnapshot: nextCostSnapshot }
            : {}),
          ...(dto.supplierDiscountSnapshotPercent !== undefined
            ? {
                supplierDiscountSnapshotPercent:
                  nextSupplierDiscountSnapshotPercent,
              }
            : {}),
          ...(dto.saleUnitPriceSnapshot !== undefined ||
          dto.unitPriceSnapshot !== undefined
            ? { saleUnitPriceSnapshot: nextUnitPrice }
            : {}),
          ...(shouldRecalculateSale
            ? { saleDiscountPercent: salePricing?.discountPercent ?? null }
            : {}),
          ...(shouldRecalculateSale
            ? {
                saleDiscountAmount:
                  salePricing?.discountAmount ?? nextDiscountAmount,
              }
            : {}),
          ...(dto.tags !== undefined ? { tags: nextTags } : {}),
          ...(nextTagColors !== undefined ? { tagColors: nextTagColors } : {}),
          ...(nextInventoryMovementId !== part.inventoryMovementId
            ? { inventoryMovementId: nextInventoryMovementId }
            : {}),
        },
      });

      return tx.workOrderPart.findFirst({
        where: TenantPrisma.where(tenantId, { id: partId, workOrderId }),
        include: this.partInclude(),
      });
    });
  }

  async remove(tenantId: string, workOrderId: string, partId: string) {
    return this.prisma.$transaction(async (tx) => {
      await assertWorkOrderEditable(tx, tenantId, workOrderId);

      const part = await tx.workOrderPart.findFirst({
        where: TenantPrisma.where(tenantId, { id: partId, workOrderId }),
      });
      if (!part) throw new NotFoundException('Work order part not found');

      if (
        part.inventoryMovementId &&
        part.inventoryItemId &&
        part.stockEffect === 'CONSUME'
      ) {
        const inventoryItem = await tx.inventoryItem.findFirst({
          where: TenantPrisma.where(tenantId, { id: part.inventoryItemId }),
        });
        if (!inventoryItem)
          throw new NotFoundException('Inventory item not found');

        const qty = this.toDec(part.quantity);
        await tx.inventoryItem.update({
          where: { id: inventoryItem.id },
          data: {
            onHand: this.toDec(inventoryItem.onHand).plus(qty),
          },
        });

        await tx.inventoryMovement.create({
          data: TenantPrisma.createData(tenantId, {
            materialId: inventoryItem.materialId,
            inventoryItemId: inventoryItem.id,
            reason: 'WORKORDER_REVERT',
            deltaOnHand: qty,
            deltaReserved: new Prisma.Decimal(0),
            note: `WO ${workOrderId} delete part ${part.id}`,
          }),
        });
      }

      await tx.workOrderPart.delete({
        where: { id: part.id },
      });

      return { success: true };
    });
  }

  async reorder(
    tenantId: string,
    workOrderId: string,
    dto: ReorderWorkOrderPartsDto,
  ) {
    await assertWorkOrderEditable(this.prisma, tenantId, workOrderId);
    const scopeServiceId = dto.serviceId ?? null;
    const cleanIds = Array.from(
      new Set(dto.orderedIds.map((value) => value.trim()).filter(Boolean)),
    );

    const existing = await this.prisma.workOrderPart.findMany({
      where: TenantPrisma.where(tenantId, {
        workOrderId,
        serviceId: scopeServiceId,
      }),
      select: { id: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });

    if (existing.length === 0) return { success: true };
    if (cleanIds.length !== existing.length) {
      throw new BadRequestException(
        'Ordered ids must include all scoped parts exactly once',
      );
    }

    const existingIds = new Set(existing.map((item) => item.id));
    for (const id of cleanIds) {
      if (!existingIds.has(id)) {
        throw new NotFoundException(`Work order part not found: ${id}`);
      }
    }

    await this.prisma.$transaction(
      cleanIds.map((id, index) =>
        this.prisma.workOrderPart.updateMany({
          where: TenantPrisma.where(tenantId, {
            id,
            workOrderId,
            serviceId: scopeServiceId,
          }),
          data: { position: index },
        }),
      ),
    );

    return { success: true };
  }

  private partInclude() {
    return {
      service: {
        select: { id: true, name: true, status: true, position: true },
      },
      labor: {
        select: { id: true, name: true, status: true, mechanicId: true },
      },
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
      material: {
        select: { id: true, sku: true, name: true, brand: true, unit: true },
      },
      supplierSnapshot: {
        select: { id: true, name: true },
      },
    } satisfies Prisma.WorkOrderPartInclude;
  }

  private async validatePartLinks({
    tenantId,
    workOrderId,
    serviceId,
    laborId,
    tx,
  }: {
    tenantId: string;
    workOrderId: string;
    serviceId: string | null;
    laborId: string | null;
    tx: Prisma.TransactionClient;
  }) {
    // Sin M.O. ligada: el servicio se valida contra la OT y el tenant y, si no llega, con 1 servicio
    // va al principal y con 2 o más queda en «General de la OT» (null).
    let resolvedServiceId = await resolveLineServiceId(
      tx,
      tenantId,
      workOrderId,
      serviceId,
    );

    if (laborId) {
      const labor = await tx.workOrderServiceLabor.findFirst({
        where: TenantPrisma.where(tenantId, { id: laborId, workOrderId }),
        select: { id: true, serviceId: true },
      });
      if (!labor) throw new NotFoundException('Work order labor not found');

      if (serviceId && labor.serviceId !== serviceId) {
        throw new BadRequestException(
          'Labor does not belong to the provided service',
        );
      }
      // La pieza sigue siempre el servicio de su M.O. (también si está en General).
      resolvedServiceId = labor.serviceId;
    }

    return { serviceId: resolvedServiceId, laborId };
  }

  private async getInventoryItemWithMaterial(
    tenantId: string,
    inventoryItemId: string,
    tx: Prisma.TransactionClient,
  ) {
    const inventoryItem = await tx.inventoryItem.findFirst({
      where: TenantPrisma.where(tenantId, { id: inventoryItemId }),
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

    if (!inventoryItem) throw new NotFoundException('Inventory item not found');
    return inventoryItem;
  }

  private resolvePartSalePricing({
    quantity,
    unitPriceSnapshot,
    discountPercent,
    discountAmount,
  }: {
    quantity: Prisma.Decimal;
    unitPriceSnapshot: Prisma.Decimal | null;
    discountPercent: Prisma.Decimal | null;
    discountAmount: Prisma.Decimal;
  }) {
    if (!unitPriceSnapshot) {
      return {
        discountPercent,
        discountAmount,
        subtotal: null,
      };
    }

    const base = unitPriceSnapshot.mul(quantity);
    let percent = discountPercent;
    if (!percent && discountAmount.greaterThan(0)) {
      percent = base.greaterThan(0)
        ? Prisma.Decimal.min(
            new Prisma.Decimal(100),
            discountAmount.div(base).mul(100),
          ).toDecimalPlaces(2)
        : null;
    }

    const resolvedAmount = base
      .mul(percent ?? new Prisma.Decimal(0))
      .div(100)
      .toDecimalPlaces(2);

    return {
      discountPercent: percent,
      discountAmount: resolvedAmount,
      subtotal: decimalMinZero(base.minus(resolvedAmount)),
    };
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

    if (!workOrder) throw new NotFoundException('Work order not found');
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

  private toDec(value: Prisma.Decimal | string | number) {
    return requireDecimal(value, 'decimal');
  }

  private toDecOrNull(value: Prisma.Decimal | string | number | null) {
    return toDecimal(value);
  }

  private async getSuggestedSalePrice(
    tenantId: string,
    materialId: string,
    supplierId: string | null,
    tx: Prisma.TransactionClient,
  ) {
    if (!tx.material || typeof tx.material.findFirst !== 'function') {
      return null;
    }

    const material = await tx.material.findFirst({
      where: TenantPrisma.where(tenantId, { id: materialId }),
      include: { inventoryItem: true },
    });
    if (!material) {
      throw new NotFoundException('Material not found');
    }
    if (material.salePriceBase) {
      return material.salePriceBase;
    }

    const supplierProduct = supplierId
      ? await tx.supplierProduct.findFirst({
          where: TenantPrisma.where(tenantId, { supplierId, materialId }),
        })
      : null;
    const settings = this.inventorySettingsResolver
      ? await this.inventorySettingsResolver.resolveForMaterial(
          tenantId,
          materialId,
          tx,
        )
      : null;
    return calculateSuggestedSaleUnitPriceNet({
      costBase:
        supplierProduct?.lastCost ??
        material.inventoryItem?.lastCost ??
        material.inventoryItem?.averageCost ??
        null,
      marginPercent: settings?.marginPercent ?? null,
      taxPercent: settings?.taxPercent ?? null,
      discountPercent: settings?.discountPercent ?? null,
    });
  }

  private normalizeTagColorsMap(
    value?: Prisma.JsonValue | Record<string, string> | null,
    tags: string[] = [],
  ) {
    const source =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const validColors = new Set(Object.values(WorkOrderTagColorKey));
    const allowedTags = new Set(tags);
    const result: Record<string, WorkOrderTagColorKey> = {};

    for (const [tag, rawColor] of Object.entries(source)) {
      if (!allowedTags.has(tag)) continue;
      if (typeof rawColor !== 'string') continue;
      const color = rawColor.toLowerCase();
      if (validColors.has(color as WorkOrderTagColorKey)) {
        result[tag] = color as WorkOrderTagColorKey;
      }
    }
    return result;
  }
}
