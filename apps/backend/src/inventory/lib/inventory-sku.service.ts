import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { sanitizeSkuToken } from './inventory-normalization.util';

@Injectable()
export class InventorySkuService {
  constructor(private readonly prisma: PrismaService) {}

  async generate(tenantId: string, input: { categoryName?: string | null; subcategoryName?: string | null; brand?: string | null }) {
    const tokenA = sanitizeSkuToken(input.subcategoryName || input.categoryName || 'MAT');
    const tokenB = sanitizeSkuToken(input.brand || 'GEN');
    const prefix = [tokenA || 'MAT', tokenB || 'GEN'].join('-');

    const matches = await this.prisma.material.findMany({
      where: TenantPrisma.where(tenantId, {
        sku: { startsWith: `${prefix}-` },
      }),
      select: { sku: true },
      orderBy: { createdAt: 'desc' },
    });

    let next = 1;
    for (const match of matches) {
      const current = match.sku?.match(new RegExp(`^${prefix}-(\\d+)$`));
      if (!current) continue;
      const parsed = Number(current[1]);
      if (Number.isFinite(parsed) && parsed >= next) {
        next = parsed + 1;
      }
    }

    return `${prefix}-${String(next).padStart(4, '0')}`;
  }
}
