import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminService {
  constructor(private prisma: PrismaService) {}

  async listTenants() {
    return this.prisma.tenant.findMany({
      select: {
        id: true,
        name: true,
        createdAt: true,
        settings: {
          select: {
            plateLookupAllowed: true,
            plateLookupEnabled: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async updateTenantFeatures(
    tenantId: string,
    dto: { plateLookupAllowed?: boolean },
  ) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });

    if (!tenant) throw new NotFoundException('Tenant not found');

    return this.prisma.tenantSettings.upsert({
      where: { tenantId },
      create: { tenantId, ...dto },
      update: dto,
      select: {
        tenantId: true,
        plateLookupAllowed: true,
        plateLookupEnabled: true,
      },
    });
  }
}
