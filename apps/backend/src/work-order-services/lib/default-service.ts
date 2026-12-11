import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma';

type DbClient = Prisma.TransactionClient | PrismaService;

export type DefaultServiceRow = {
  id: string;
  name: string;
  description: string | null;
  note: string | null;
  serviceTemplateId: string | null;
  estimatedMinutes: number;
};

const DEFAULT_SERVICE_SELECT = {
  id: true,
  name: true,
  description: true,
  note: true,
  serviceTemplateId: true,
  estimatedMinutes: true,
} as const;

/**
 * Servicio principal de la OT (D-312). Si por algún dato anterior a T-0054 no hubiera ninguno
 * marcado, cae al de menor `position` para no dejar la OT sin destino por defecto.
 */
export async function findDefaultService(
  db: DbClient,
  tenantId: string,
  workOrderId: string,
): Promise<DefaultServiceRow | null> {
  const marked = await db.workOrderService.findFirst({
    where: TenantPrisma.where(tenantId, { workOrderId, isDefault: true }),
    select: DEFAULT_SERVICE_SELECT,
  });
  if (marked) return marked;

  return db.workOrderService.findFirst({
    where: TenantPrisma.where(tenantId, { workOrderId }),
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: DEFAULT_SERVICE_SELECT,
  });
}

/**
 * Destino de una línea (M.O. o material) que se apunta a la OT:
 * - llega un `serviceId` -> se verifica contra la OT y el tenant (404 si no es suyo);
 * - no llega: con 0 o 1 servicio va al principal; con 2 o más queda sin servicio
 *   («General de la OT», `null`).
 */
export async function resolveLineServiceId(
  db: DbClient,
  tenantId: string,
  workOrderId: string,
  requested: string | null | undefined,
): Promise<string | null> {
  const wanted = requested?.trim() || null;
  if (wanted) {
    const service = await db.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, { id: wanted, workOrderId }),
      select: { id: true },
    });
    if (!service) throw new NotFoundException('Work order service not found');
    return service.id;
  }

  const total = await db.workOrderService.count({
    where: TenantPrisma.where(tenantId, { workOrderId }),
  });
  if (total >= 2) return null;

  const principal = await findDefaultService(db, tenantId, workOrderId);
  return principal?.id ?? null;
}

/**
 * El principal está «vacío» cuando aún no se ha usado: sin nombre, plantilla, descripción, nota,
 * estimación, M.O., material ni fichajes. Entonces se rellena en vez de crear un segundo servicio.
 */
export async function isEmptyDefault(
  db: DbClient,
  tenantId: string,
  workOrderId: string,
  service: DefaultServiceRow,
): Promise<boolean> {
  if (
    service.name.trim() !== '' ||
    service.serviceTemplateId ||
    service.description ||
    service.note ||
    service.estimatedMinutes > 0
  ) {
    return false;
  }

  const scope = TenantPrisma.where(tenantId, { workOrderId });
  const [labors, parts, entries] = await Promise.all([
    db.workOrderServiceLabor.count({
      where: { ...scope, serviceId: service.id },
    }),
    db.workOrderPart.count({ where: { ...scope, serviceId: service.id } }),
    db.timeEntry.count({ where: { ...scope, workOrderServiceId: service.id } }),
  ]);
  return labors === 0 && parts === 0 && entries === 0;
}
