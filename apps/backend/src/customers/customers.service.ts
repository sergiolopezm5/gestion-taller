import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService) {}

  list(tenantId: string) {
    return this.prisma.customer.findMany({
      where: TenantPrisma.where(tenantId),
      orderBy: { createdAt: 'desc' },
    });
  }

  create(
    tenantId: string,
    data: { name: string; phone?: string; email?: string },
  ) {
    return this.prisma.customer.create({
      data: TenantPrisma.createData(tenantId, data),
    });
  }
}
