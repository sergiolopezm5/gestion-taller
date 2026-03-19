import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService) {}

  list(tenantId: string, search?: string, active?: string) {
    const activeFilter = this.resolveActiveFilter(active);

    const searchFilter = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { nif: { contains: search, mode: 'insensitive' as const } },
            { phone: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
            { city: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    return this.prisma.customer.findMany({
      where: TenantPrisma.where(
        tenantId,
        activeFilter === undefined
          ? searchFilter
          : { isActive: activeFilter, ...searchFilter },
      ),
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });

    if (!customer) throw new NotFoundException('Customer not found');

    return customer;
  }

  create(tenantId: string, dto: CreateCustomerDto) {
    return this.prisma.customer.create({
      data: TenantPrisma.createData(tenantId, {
        name: dto.name.trim(),
        customerType: dto.customerType,
        companyName: dto.companyName?.trim(),
        nif: dto.nif?.trim(),
        phone: dto.phone?.trim(),
        phone2: dto.phone2?.trim(),
        email: dto.email?.trim(),
        address: dto.address?.trim(),
        city: dto.city?.trim(),
        province: dto.province?.trim(),
        postalCode: dto.postalCode?.trim(),
        country: dto.country?.trim(),
        notes: dto.notes?.trim(),
        isActive: dto.isActive ?? true,
      }),
    });
  }

  async update(tenantId: string, id: string, dto: UpdateCustomerDto) {
    const result = await this.prisma.customer.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.customerType !== undefined
          ? { customerType: dto.customerType }
          : {}),
        ...(dto.companyName !== undefined
          ? { companyName: dto.companyName.trim() || null }
          : {}),
        ...(dto.nif !== undefined ? { nif: dto.nif.trim() || null } : {}),
        ...(dto.phone !== undefined
          ? { phone: dto.phone.trim() || null }
          : {}),
        ...(dto.phone2 !== undefined
          ? { phone2: dto.phone2.trim() || null }
          : {}),
        ...(dto.email !== undefined
          ? { email: dto.email.trim() || null }
          : {}),
        ...(dto.address !== undefined
          ? { address: dto.address.trim() || null }
          : {}),
        ...(dto.city !== undefined ? { city: dto.city.trim() || null } : {}),
        ...(dto.province !== undefined
          ? { province: dto.province.trim() || null }
          : {}),
        ...(dto.postalCode !== undefined
          ? { postalCode: dto.postalCode.trim() || null }
          : {}),
        ...(dto.country !== undefined
          ? { country: dto.country.trim() || null }
          : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes.trim() || null }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Customer not found');
    }

    return this.prisma.customer.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
  }

  async softDelete(tenantId: string, id: string) {
    const result = await this.prisma.customer.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: { isActive: false },
    });

    if (result.count === 0) {
      throw new NotFoundException('Customer not found');
    }

    return { success: true };
  }

  private resolveActiveFilter(active?: string): boolean | undefined {
    if (active === 'all') return undefined;
    if (active === 'false') return false;
    return true;
  }
}
