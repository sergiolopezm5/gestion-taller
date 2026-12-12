import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma';

type DbClient = Prisma.TransactionClient | PrismaService;

export const WORK_ORDER_INVOICED_MESSAGE =
  'La orden está facturada y no se puede modificar';

/**
 * Garantiza que una orden de trabajo existe para el tenant y que es editable
 * (no facturada). Lanza NotFoundException si no existe y ConflictException si
 * ya está facturada. Llamar al inicio de toda operación mutadora sobre una OT o
 * sus sub-recursos (piezas, servicios, manos de obra, inspecciones, fichajes).
 */
export async function assertWorkOrderEditable(
  db: DbClient,
  tenantId: string,
  workOrderId: string,
): Promise<void> {
  const workOrder = await db.workOrder.findFirst({
    where: TenantPrisma.where(tenantId, { id: workOrderId }),
    select: { id: true, invoicedAt: true },
  });

  if (!workOrder) throw new NotFoundException('Work order not found');
  if (workOrder.invoicedAt) {
    throw new ConflictException(WORK_ORDER_INVOICED_MESSAGE);
  }
}
