import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import { toDecimal } from '../common/utils/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { DocumentSequenceService } from '../procurement/document-sequence.service';
import { CreateSupplierRectificationInvoiceDto } from './dto/create-supplier-rectification-invoice.dto';
import { UpdateSupplierRectificationInvoiceDto } from './dto/update-supplier-rectification-invoice.dto';

@Injectable()
export class SupplierRectificationInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: DocumentSequenceService,
  ) {}

  list(tenantId: string) {
    return this.prisma.supplierRectificationInvoice.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        supplier: true,
        supplierInvoice: true,
        supplierReturn: true,
        lines: {
          include: {
            material: true,
            supplierInvoiceLine: true,
            supplierReturnLine: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { invoiceDate: 'desc' },
    });
  }

  async getOne(tenantId: string, id: string) {
    const item = await this.prisma.supplierRectificationInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        supplierInvoice: true,
        supplierReturn: true,
        lines: {
          include: {
            material: true,
            supplierInvoiceLine: true,
            supplierReturnLine: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!item)
      throw new NotFoundException('Supplier rectification invoice not found');
    return item;
  }

  async create(tenantId: string, dto: CreateSupplierRectificationInvoiceDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.ensureLinks(
        tx,
        tenantId,
        dto.supplierId,
        dto.supplierInvoiceId,
        dto.supplierReturnId,
      );

      const internalNumber =
        dto.internalNumber?.trim() ||
        (await this.sequence.next(
          tx,
          tenantId,
          DocumentType.SUPPLIER_RECTIFICATION_INVOICE,
        ));

      const record = await tx.supplierRectificationInvoice.create({
        data: TenantPrisma.createData(tenantId, {
          supplierId: dto.supplierId,
          supplierInvoiceId: dto.supplierInvoiceId,
          supplierReturnId: dto.supplierReturnId?.trim() || null,
          internalNumber,
          supplierRectificationNumber:
            dto.supplierRectificationNumber?.trim() || null,
          type: dto.type ?? 'PARTIAL',
          invoiceDate: new Date(dto.invoiceDate),
          totalNet: toDecimal(dto.totalNet),
          totalTax: toDecimal(dto.totalTax),
          totalGross: toDecimal(dto.totalGross),
          notes: dto.notes?.trim() || null,
        }),
      });

      if (dto.lines?.length) {
        for (const line of dto.lines) {
          const materialId =
            line.materialId?.trim() ||
            (line.supplierInvoiceLineId
              ? (
                  await tx.supplierInvoiceLine.findFirst({
                    where: TenantPrisma.where(tenantId, {
                      id: line.supplierInvoiceLineId,
                    }),
                    select: { materialId: true },
                  })
                )?.materialId
              : null) ||
            (line.supplierReturnLineId
              ? (
                  await tx.supplierReturnLine.findFirst({
                    where: TenantPrisma.where(tenantId, {
                      id: line.supplierReturnLineId,
                    }),
                    select: { materialId: true },
                  })
                )?.materialId
              : null) ||
            null;

          if (materialId) {
            const material = await tx.material.findFirst({
              where: TenantPrisma.where(tenantId, { id: materialId }),
              select: { id: true },
            });
            if (!material) throw new NotFoundException('Material not found');
          }

          await tx.supplierRectificationInvoiceLine.create({
            data: TenantPrisma.createData(tenantId, {
              supplierRectificationInvoiceId: record.id,
              supplierInvoiceLineId: line.supplierInvoiceLineId?.trim() || null,
              supplierReturnLineId: line.supplierReturnLineId?.trim() || null,
              materialId,
              quantity: toDecimal(line.quantity),
              unitCost: toDecimal(line.unitCost),
              supplierDiscountPercent: toDecimal(line.supplierDiscountPercent),
              supplierTaxPercent: toDecimal(line.supplierTaxPercent),
              totalNet: toDecimal(line.totalNet),
              nameSnapshot: line.nameSnapshot.trim(),
            }),
          });
        }
      }

      return this.getOneWithTx(tx, tenantId, record.id);
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateSupplierRectificationInvoiceDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.supplierRectificationInvoice.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
      });
      if (!current) {
        throw new NotFoundException('Supplier rectification invoice not found');
      }

      const nextSupplierId = dto.supplierId ?? current.supplierId;
      const nextInvoiceId = dto.supplierInvoiceId ?? current.supplierInvoiceId;
      const nextReturnId =
        dto.supplierReturnId === undefined
          ? current.supplierReturnId
          : dto.supplierReturnId || null;
      await this.ensureLinks(
        tx,
        tenantId,
        nextSupplierId,
        nextInvoiceId,
        nextReturnId || undefined,
      );

      await tx.supplierRectificationInvoice.update({
        where: { id },
        data: {
          ...(dto.supplierId !== undefined
            ? { supplierId: dto.supplierId }
            : {}),
          ...(dto.supplierInvoiceId !== undefined
            ? { supplierInvoiceId: dto.supplierInvoiceId }
            : {}),
          ...(dto.supplierReturnId !== undefined
            ? { supplierReturnId: dto.supplierReturnId?.trim() || null }
            : {}),
          ...(dto.supplierRectificationNumber !== undefined
            ? {
                supplierRectificationNumber:
                  dto.supplierRectificationNumber?.trim() || null,
              }
            : {}),
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.invoiceDate !== undefined
            ? { invoiceDate: new Date(dto.invoiceDate) }
            : {}),
          ...(dto.totalNet !== undefined
            ? { totalNet: toDecimal(dto.totalNet) }
            : {}),
          ...(dto.totalTax !== undefined
            ? { totalTax: toDecimal(dto.totalTax) }
            : {}),
          ...(dto.totalGross !== undefined
            ? { totalGross: toDecimal(dto.totalGross) }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
        },
      });

      if (dto.lines) {
        await tx.supplierRectificationInvoiceLine.deleteMany({
          where: TenantPrisma.where(tenantId, {
            supplierRectificationInvoiceId: id,
          }),
        });

        for (const line of dto.lines) {
          await tx.supplierRectificationInvoiceLine.create({
            data: TenantPrisma.createData(tenantId, {
              supplierRectificationInvoiceId: id,
              supplierInvoiceLineId: line.supplierInvoiceLineId?.trim() || null,
              supplierReturnLineId: line.supplierReturnLineId?.trim() || null,
              materialId: line.materialId?.trim() || null,
              quantity: toDecimal(line.quantity),
              unitCost: toDecimal(line.unitCost),
              supplierDiscountPercent: toDecimal(line.supplierDiscountPercent),
              supplierTaxPercent: toDecimal(line.supplierTaxPercent),
              totalNet: toDecimal(line.totalNet),
              nameSnapshot: line.nameSnapshot.trim(),
            }),
          });
        }
      }

      return this.getOneWithTx(tx, tenantId, id);
    });
  }

  async remove(tenantId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.supplierRectificationInvoice.findFirst({
        where: TenantPrisma.where(tenantId, { id }),
        select: { id: true },
      });
      if (!current) {
        throw new NotFoundException('Supplier rectification invoice not found');
      }

      await tx.supplierRectificationInvoice.delete({ where: { id } });
      return { id, deleted: true };
    });
  }

  private async ensureLinks(
    tx: Prisma.TransactionClient,
    tenantId: string,
    supplierId: string,
    supplierInvoiceId: string,
    supplierReturnId?: string,
  ) {
    const supplier = await tx.supplier.findFirst({
      where: TenantPrisma.where(tenantId, { id: supplierId }),
      select: { id: true },
    });
    if (!supplier) throw new NotFoundException('Supplier not found');

    const supplierInvoice = await tx.supplierInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id: supplierInvoiceId }),
      select: { id: true, supplierId: true },
    });
    if (!supplierInvoice)
      throw new NotFoundException('Supplier invoice not found');
    if (supplierInvoice.supplierId !== supplierId) {
      throw new BadRequestException(
        'supplierId must match supplierInvoice.supplierId',
      );
    }

    if (supplierReturnId) {
      const supplierReturn = await tx.supplierReturn.findFirst({
        where: TenantPrisma.where(tenantId, { id: supplierReturnId }),
        select: { id: true, supplierId: true },
      });
      if (!supplierReturn)
        throw new NotFoundException('Supplier return not found');
      if (supplierReturn.supplierId !== supplierId) {
        throw new BadRequestException(
          'supplierId must match supplierReturn.supplierId',
        );
      }
    }
  }

  private getOneWithTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
  ) {
    return tx.supplierRectificationInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        supplierInvoice: true,
        supplierReturn: true,
        lines: {
          include: {
            material: true,
            supplierInvoiceLine: true,
            supplierReturnLine: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }
}
