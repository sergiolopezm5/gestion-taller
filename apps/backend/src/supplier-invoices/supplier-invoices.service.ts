import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateSupplierInvoiceDto } from './dto/create-supplier-invoice.dto';
import { LinkSupplierInvoiceReceiptsDto } from './dto/link-supplier-invoice-receipts.dto';

@Injectable()
export class SupplierInvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string) {
    return this.prisma.supplierInvoice.findMany({
      where: TenantPrisma.where(tenantId),
      include: {
        supplier: true,
        receipts: {
          include: {
            goodsReceipt: {
              include: { supplier: true, purchaseOrder: true },
            },
          },
        },
      },
      orderBy: { invoiceDate: 'desc' },
    });
  }

  async getOne(tenantId: string, id: string) {
    const invoice = await this.prisma.supplierInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        supplier: true,
        receipts: {
          include: {
            goodsReceipt: {
              include: { supplier: true, purchaseOrder: true },
            },
          },
        },
      },
    });
    if (!invoice) {
      throw new NotFoundException('Supplier invoice not found');
    }
    return invoice;
  }

  async create(tenantId: string, dto: CreateSupplierInvoiceDto) {
    const supplier = await this.prisma.supplier.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.supplierId }),
      select: { id: true },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    return this.prisma.supplierInvoice.create({
      data: TenantPrisma.createData(tenantId, {
        supplierId: dto.supplierId,
        invoiceNumber: dto.invoiceNumber.trim(),
        invoiceDate: new Date(dto.invoiceDate),
      }),
      include: { supplier: true, receipts: true },
    });
  }

  async linkReceipts(tenantId: string, id: string, dto: LinkSupplierInvoiceReceiptsDto) {
    const invoice = await this.prisma.supplierInvoice.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!invoice) {
      throw new NotFoundException('Supplier invoice not found');
    }

    const uniqueIds = Array.from(new Set(dto.goodsReceiptIds.map((value) => value.trim()).filter(Boolean)));
    if (uniqueIds.length === 0) {
      throw new BadRequestException('goodsReceiptIds cannot be empty');
    }

    const receipts = await this.prisma.goodsReceipt.findMany({
      where: TenantPrisma.where(tenantId, { id: { in: uniqueIds } }),
      select: { id: true, supplierId: true },
    });
    if (receipts.length !== uniqueIds.length) {
      throw new NotFoundException('One or more goods receipts were not found');
    }

    for (const receipt of receipts) {
      if (receipt.supplierId !== invoice.supplierId) {
        throw new BadRequestException('All linked receipts must belong to the same supplier as the invoice');
      }
    }

    await this.prisma.$transaction(
      uniqueIds.map((goodsReceiptId) =>
        this.prisma.supplierInvoiceReceipt.upsert({
          where: {
            tenantId_supplierInvoiceId_goodsReceiptId: {
              tenantId,
              supplierInvoiceId: id,
              goodsReceiptId,
            },
          },
          create: TenantPrisma.createData(tenantId, {
            supplierInvoiceId: id,
            goodsReceiptId,
          }),
          update: {},
        }),
      ),
    );

    return this.getOne(tenantId, id);
  }
}
