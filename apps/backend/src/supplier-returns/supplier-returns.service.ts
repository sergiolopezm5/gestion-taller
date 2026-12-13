import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import { requireDecimal, toDecimal } from '../common/utils/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { DocumentSequenceService } from '../procurement/document-sequence.service';
import { CreateSupplierReturnDto } from './dto/create-supplier-return.dto';
import { UpdateSupplierReturnDto } from './dto/update-supplier-return.dto';

@Injectable()
export class SupplierReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: DocumentSequenceService,
  ) {}

  list(tenantId: string) {
    return this.prisma.supplierReturn.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        supplier: true,
        workOrder: { select: { id: true, status: true } },
        vehicle: {
          select: { id: true, plate: true, brand: true, model: true },
        },
        lines: {
          include: {
            material: true,
            goodsReceiptLine: true,
            supplierInvoiceLine: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOne(tenantId: string, id: string) {
    const item = await this.prisma.supplierReturn.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        workOrder: true,
        vehicle: true,
        lines: {
          include: {
            material: true,
            goodsReceiptLine: true,
            supplierInvoiceLine: true,
            inventoryMovement: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!item) throw new NotFoundException('Supplier return not found');
    return item;
  }

  async create(tenantId: string, dto: CreateSupplierReturnDto) {
    if (!dto.lines.length) {
      throw new BadRequestException('At least one line is required');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.ensureHeaderLinks(
        tx,
        tenantId,
        dto.supplierId,
        dto.workOrderId,
        dto.vehicleId,
      );

      const internalNumber =
        dto.internalNumber?.trim() ||
        (await this.sequence.next(tx, tenantId, DocumentType.SUPPLIER_RETURN));

      const record = await tx.supplierReturn.create({
        data: TenantPrisma.createData(tenantId, {
          supplierId: dto.supplierId,
          workOrderId: dto.workOrderId?.trim() || null,
          vehicleId: dto.vehicleId?.trim() || null,
          internalNumber,
          supplierReturnNumber: dto.supplierReturnNumber?.trim() || null,
          notes: dto.notes?.trim() || null,
          status: dto.confirm ? 'CONFIRMED' : 'DRAFT',
          confirmedAt: dto.confirm ? new Date() : null,
        }),
      });

      for (const line of dto.lines) {
        const quantity = requireDecimal(line.quantity, 'quantity');
        if (quantity.lessThanOrEqualTo(new Prisma.Decimal(0))) {
          throw new BadRequestException('quantity must be greater than zero');
        }

        const goodsReceiptLine = line.goodsReceiptLineId
          ? await tx.goodsReceiptLine.findFirst({
              where: TenantPrisma.where(tenantId, {
                id: line.goodsReceiptLineId,
              }),
            })
          : null;
        if (line.goodsReceiptLineId && !goodsReceiptLine) {
          throw new NotFoundException('Goods receipt line not found');
        }

        const supplierInvoiceLine = line.supplierInvoiceLineId
          ? await tx.supplierInvoiceLine.findFirst({
              where: TenantPrisma.where(tenantId, {
                id: line.supplierInvoiceLineId,
              }),
            })
          : null;
        if (line.supplierInvoiceLineId && !supplierInvoiceLine) {
          throw new NotFoundException('Supplier invoice line not found');
        }

        const materialId =
          line.materialId?.trim() ||
          goodsReceiptLine?.materialId ||
          supplierInvoiceLine?.materialId ||
          null;
        if (!materialId) {
          throw new BadRequestException(
            'materialId is required unless goodsReceiptLineId or supplierInvoiceLineId is provided',
          );
        }
        await this.ensureMaterialAndInventory(tx, tenantId, materialId);

        await tx.supplierReturnLine.create({
          data: TenantPrisma.createData(tenantId, {
            supplierReturnId: record.id,
            goodsReceiptLineId: goodsReceiptLine?.id || null,
            supplierInvoiceLineId: supplierInvoiceLine?.id || null,
            workOrderId:
              line.workOrderId?.trim() ||
              goodsReceiptLine?.workOrderId ||
              supplierInvoiceLine?.workOrderId ||
              record.workOrderId,
            vehicleId:
              line.vehicleId?.trim() ||
              goodsReceiptLine?.vehicleId ||
              supplierInvoiceLine?.vehicleId ||
              record.vehicleId,
            materialId,
            quantity,
            unitCost:
              toDecimal(line.unitCost) ||
              goodsReceiptLine?.unitCostNet ||
              supplierInvoiceLine?.unitCostNet ||
              null,
            supplierReferenceSnapshot:
              line.supplierReferenceSnapshot?.trim() ||
              goodsReceiptLine?.supplierReferenceSnapshot ||
              supplierInvoiceLine?.supplierReferenceSnapshot ||
              null,
            nameSnapshot:
              line.nameSnapshot.trim() ||
              goodsReceiptLine?.nameSnapshot ||
              supplierInvoiceLine?.nameSnapshot ||
              'Return line',
          }),
        });
      }

      if (dto.confirm) {
        await this.confirmTx(tx, tenantId, record.id);
      }

      return this.getOneWithTx(tx, tenantId, record.id);
    });
  }

  async update(tenantId: string, id: string, dto: UpdateSupplierReturnDto) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.supplierReturn.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: { lines: true },
      });
      if (!current) throw new NotFoundException('Supplier return not found');

      await this.ensureHeaderLinks(
        tx,
        tenantId,
        dto.supplierId ?? current.supplierId,
        dto.workOrderId === undefined
          ? current.workOrderId || undefined
          : dto.workOrderId || undefined,
        dto.vehicleId === undefined
          ? current.vehicleId || undefined
          : dto.vehicleId || undefined,
      );

      await tx.supplierReturn.update({
        where: { id },
        data: {
          ...(dto.supplierId !== undefined
            ? { supplierId: dto.supplierId }
            : {}),
          ...(dto.workOrderId !== undefined
            ? { workOrderId: dto.workOrderId?.trim() || null }
            : {}),
          ...(dto.vehicleId !== undefined
            ? { vehicleId: dto.vehicleId?.trim() || null }
            : {}),
          ...(dto.supplierReturnNumber !== undefined
            ? { supplierReturnNumber: dto.supplierReturnNumber?.trim() || null }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
        },
      });

      if (dto.lines) {
        const hasMovement = current.lines.some((line) =>
          Boolean(line.inventoryMovementId),
        );
        if (hasMovement) {
          throw new BadRequestException(
            'Cannot replace lines after stock movements have been generated',
          );
        }
        await tx.supplierReturnLine.deleteMany({
          where: TenantPrisma.where(tenantId, { supplierReturnId: id }),
        });
        for (const line of dto.lines) {
          const quantity = requireDecimal(line.quantity, 'quantity');
          if (quantity.lessThanOrEqualTo(new Prisma.Decimal(0))) {
            throw new BadRequestException('quantity must be greater than zero');
          }
          const goodsReceiptLine = line.goodsReceiptLineId
            ? await tx.goodsReceiptLine.findFirst({
                where: TenantPrisma.where(tenantId, {
                  id: line.goodsReceiptLineId,
                }),
              })
            : null;
          if (line.goodsReceiptLineId && !goodsReceiptLine) {
            throw new NotFoundException('Goods receipt line not found');
          }
          const supplierInvoiceLine = line.supplierInvoiceLineId
            ? await tx.supplierInvoiceLine.findFirst({
                where: TenantPrisma.where(tenantId, {
                  id: line.supplierInvoiceLineId,
                }),
              })
            : null;
          if (line.supplierInvoiceLineId && !supplierInvoiceLine) {
            throw new NotFoundException('Supplier invoice line not found');
          }
          const materialId =
            line.materialId?.trim() ||
            goodsReceiptLine?.materialId ||
            supplierInvoiceLine?.materialId ||
            null;
          if (!materialId) {
            throw new BadRequestException(
              'materialId is required unless goodsReceiptLineId or supplierInvoiceLineId is provided',
            );
          }
          await this.ensureMaterialAndInventory(tx, tenantId, materialId);

          await tx.supplierReturnLine.create({
            data: TenantPrisma.createData(tenantId, {
              supplierReturnId: id,
              goodsReceiptLineId: goodsReceiptLine?.id || null,
              supplierInvoiceLineId: supplierInvoiceLine?.id || null,
              workOrderId:
                line.workOrderId?.trim() ||
                goodsReceiptLine?.workOrderId ||
                supplierInvoiceLine?.workOrderId ||
                current.workOrderId,
              vehicleId:
                line.vehicleId?.trim() ||
                goodsReceiptLine?.vehicleId ||
                supplierInvoiceLine?.vehicleId ||
                current.vehicleId,
              materialId,
              quantity,
              unitCost:
                toDecimal(line.unitCost) ||
                goodsReceiptLine?.unitCostNet ||
                supplierInvoiceLine?.unitCostNet ||
                null,
              supplierReferenceSnapshot:
                line.supplierReferenceSnapshot?.trim() ||
                goodsReceiptLine?.supplierReferenceSnapshot ||
                supplierInvoiceLine?.supplierReferenceSnapshot ||
                null,
              nameSnapshot:
                line.nameSnapshot.trim() ||
                goodsReceiptLine?.nameSnapshot ||
                supplierInvoiceLine?.nameSnapshot ||
                'Return line',
            }),
          });
        }
      }

      if (dto.confirm) {
        await this.confirmTx(tx, tenantId, id);
      }

      return this.getOneWithTx(tx, tenantId, id);
    });
  }

  async confirm(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.confirmTx(tx, tenantId, id);
      return this.getOneWithTx(tx, tenantId, id);
    });
  }

  async remove(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.supplierReturn.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        include: {
          lines: { select: { id: true, inventoryMovementId: true } },
          rectificationInvoices: { select: { id: true } },
        },
      });
      if (!record) throw new NotFoundException('Supplier return not found');
      if (record.status !== 'DRAFT') {
        throw new BadRequestException(
          'Solo se pueden eliminar devoluciones en borrador',
        );
      }
      if (record.lines.some((line) => Boolean(line.inventoryMovementId))) {
        throw new BadRequestException(
          'La devolución ya sacó material del stock',
        );
      }

      const lineIds = record.lines.map((line) => line.id);
      const linkedRectificationLineCount =
        lineIds.length > 0
          ? await tx.supplierRectificationInvoiceLine.count({
              where: TenantPrisma.where(tenantId, {
                supplierReturnLineId: { in: lineIds },
              }),
            })
          : 0;
      if (
        record.rectificationInvoices.length > 0 ||
        linkedRectificationLineCount > 0
      ) {
        throw new BadRequestException(
          'La devolución tiene rectificativas vinculadas',
        );
      }

      await tx.supplierReturn.delete({ where: { id } });
      return { id, deleted: true };
    });
  }

  async confirmTx(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const current = await tx.supplierReturn.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: { lines: true },
    });
    if (!current) throw new NotFoundException('Supplier return not found');

    const settings = await tx.tenantSettings.findUnique({
      where: { tenantId },
      select: { allowNegativeStock: true },
    });
    const allowNegative = settings?.allowNegativeStock ?? false;

    for (const line of current.lines) {
      if (line.inventoryMovementId) continue;
      if (!line.materialId) {
        throw new BadRequestException(`Line ${line.id} has no materialId`);
      }

      const inventoryItem = await tx.inventoryItem.findFirst({
        where: TenantPrisma.where(tenantId, { materialId: line.materialId }),
      });
      if (!inventoryItem) {
        throw new NotFoundException(
          `Inventory item not found for material ${line.materialId}`,
        );
      }

      const nextOnHand = inventoryItem.onHand.minus(line.quantity);
      if (!allowNegative && nextOnHand.lessThan(new Prisma.Decimal(0))) {
        throw new BadRequestException(
          `Insufficient stock for material ${line.materialId}`,
        );
      }

      await tx.inventoryItem.update({
        where: { id: inventoryItem.id },
        data: { onHand: nextOnHand },
      });

      const movement = await tx.inventoryMovement.create({
        data: TenantPrisma.createData(tenantId, {
          materialId: line.materialId,
          inventoryItemId: inventoryItem.id,
          reason: 'SUPPLIER_RETURN_OUT',
          deltaOnHand: line.quantity.negated(),
          deltaReserved: new Prisma.Decimal(0),
          quantity: line.quantity,
          refType: 'SUPPLIER_RETURN_LINE',
          refId: line.id,
          unitCostSnapshot: line.unitCost,
          note: `Supplier return ${current.internalNumber}`,
        }),
      });

      await tx.supplierReturnLine.update({
        where: { id: line.id },
        data: { inventoryMovementId: movement.id },
      });
    }

    await tx.supplierReturn.update({
      where: { id },
      data: {
        status: 'CONFIRMED',
        confirmedAt: current.confirmedAt ?? new Date(),
      },
    });
  }

  private async ensureHeaderLinks(
    tx: Prisma.TransactionClient,
    tenantId: string,
    supplierId: string,
    workOrderId?: string,
    vehicleId?: string,
  ) {
    const supplier = await tx.supplier.findFirst({
      where: TenantPrisma.where(tenantId, { id: supplierId }),
      select: { id: true },
    });
    if (!supplier) throw new NotFoundException('Supplier not found');

    if (workOrderId) {
      const workOrder = await tx.workOrder.findFirst({
        where: TenantPrisma.where(tenantId, { id: workOrderId }),
        select: { id: true },
      });
      if (!workOrder) throw new NotFoundException('Work order not found');
    }

    if (vehicleId) {
      const vehicle = await tx.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: vehicleId }),
        select: { id: true },
      });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
    }
  }

  private async ensureMaterialAndInventory(
    tx: Prisma.TransactionClient,
    tenantId: string,
    materialId: string,
  ) {
    const material = await tx.material.findFirst({
      where: TenantPrisma.where(tenantId, { id: materialId }),
      select: { id: true },
    });
    if (!material) throw new NotFoundException('Material not found');
    const inventoryItem = await tx.inventoryItem.findFirst({
      where: TenantPrisma.where(tenantId, { materialId }),
      select: { id: true },
    });
    if (!inventoryItem) {
      await tx.inventoryItem.create({
        data: TenantPrisma.createData(tenantId, {
          materialId,
          onHand: 0,
          reserved: 0,
        }),
      });
    }
  }

  private getOneWithTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
  ) {
    return tx.supplierReturn.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        workOrder: true,
        vehicle: true,
        lines: {
          include: {
            material: true,
            goodsReceiptLine: true,
            supplierInvoiceLine: true,
            inventoryMovement: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }
}
