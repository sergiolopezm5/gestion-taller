import { PrismaService } from './prisma.service';

export function tenantWhere(tenantId: string, where: any = {}) {
  return { ...where, tenantId };
}

export function tenantCreateData(tenantId: string, data: any = {}) {
  return { ...data, tenantId };
}

export function tenantUpdateWhere(tenantId: string, where: any = {}) {
  return { ...where, tenantId };
}

/**
 * Helper para patrones comunes con Prisma (findMany/findUnique/etc)
 * sin olvidarte tenantId.
 */
export const TenantPrisma = {
  where: tenantWhere,
  createData: tenantCreateData,
  updateWhere: tenantUpdateWhere,
};
