import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(private prisma: PrismaService) {}

  list(tenantId: string, active?: string) {
    const activeFilter = this.resolveActiveFilter(active);

    return this.prisma.supplier.findMany({
      where: TenantPrisma.where(
        tenantId,
        activeFilter === undefined ? {} : { isActive: activeFilter },
      ),
      orderBy: { createdAt: 'desc' },
    });
  }

  create(tenantId: string, dto: CreateSupplierDto) {
    return this.prisma.supplier.create({
      data: TenantPrisma.createData(tenantId, {
        name: dto.name.trim(),
        taxId: dto.taxId.trim(),
        phone: dto.phone?.trim(),
        email: dto.email?.trim(),
        address: dto.address?.trim(),
        city: dto.city?.trim(),
        postalCode: dto.postalCode?.trim(),
        country: dto.country?.trim(),
        contactName: dto.contactName?.trim(),
        website: dto.website?.trim(),
        notes: dto.notes?.trim(),
      }),
    });
  }

  async update(tenantId: string, id: string, dto: UpdateSupplierDto) {
    const result = await this.prisma.supplier.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.taxId !== undefined ? { taxId: dto.taxId.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.email !== undefined ? { email: dto.email.trim() || null } : {}),
        ...(dto.address !== undefined
          ? { address: dto.address.trim() || null }
          : {}),
        ...(dto.city !== undefined ? { city: dto.city.trim() || null } : {}),
        ...(dto.postalCode !== undefined
          ? { postalCode: dto.postalCode.trim() || null }
          : {}),
        ...(dto.country !== undefined
          ? { country: dto.country.trim() || null }
          : {}),
        ...(dto.contactName !== undefined
          ? { contactName: dto.contactName.trim() || null }
          : {}),
        ...(dto.website !== undefined
          ? { website: dto.website.trim() || null }
          : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes.trim() || null } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Supplier not found');
    }

    return this.prisma.supplier.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
  }

  async softDelete(tenantId: string, id: string) {
    const result = await this.prisma.supplier.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: { isActive: false },
    });

    if (result.count === 0) {
      throw new NotFoundException('Supplier not found');
    }

    return { success: true };
  }

  private resolveActiveFilter(active?: string): boolean | undefined {
    if (active === 'all') return undefined;
    if (active === 'false') return false;
    return true;
  }
}
