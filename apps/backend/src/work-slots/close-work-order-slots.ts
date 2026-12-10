import { Prisma, WorkSlotStatus } from '@prisma/client';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { dateOnlyToDb, todayInZone } from '../common/time/zoned-time';

/**
 * Cierra las visitas de una OT que ya no tiene trabajo pendiente (terminada,
 * entregada o facturada), dentro de la transacción del llamador:
 * - lo que estaba en curso queda terminado;
 * - lo pendiente futuro (y lo sin planificar) se cancela y libera su hueco;
 * - lo planificado en el pasado y nunca empezado se da por hecho.
 * Sin dependencias de Nest: lo usan WorkSlotsService y WorkOrdersService.invoice().
 */
export async function closeWorkOrderSlots(
  db: Prisma.TransactionClient,
  tenantId: string,
  workOrderId: string,
  now = new Date(),
) {
  const settings = await db.tenantSettings.findUnique({
    where: { tenantId },
    select: { timeZone: true },
  });
  const today = dateOnlyToDb(
    todayInZone(settings?.timeZone ?? 'Europe/Madrid', now),
  );

  await db.workSlot.updateMany({
    where: TenantPrisma.where(tenantId, {
      workOrderId,
      status: WorkSlotStatus.IN_PROGRESS,
    }),
    data: { status: WorkSlotStatus.DONE, completedAt: now },
  });
  await db.workSlot.updateMany({
    where: TenantPrisma.where(tenantId, {
      workOrderId,
      OR: [
        { status: WorkSlotStatus.UNSCHEDULED },
        { status: WorkSlotStatus.PLANNED, startAt: { gte: now } },
        {
          status: WorkSlotStatus.PLANNED,
          startAt: null,
          scheduledDate: { gte: today },
        },
      ],
    }),
    data: { status: WorkSlotStatus.CANCELLED },
  });
  await db.workSlot.updateMany({
    where: TenantPrisma.where(tenantId, {
      workOrderId,
      OR: [
        { status: WorkSlotStatus.PLANNED, startAt: { lt: now } },
        {
          status: WorkSlotStatus.PLANNED,
          startAt: null,
          scheduledDate: { lt: today },
        },
      ],
    }),
    data: { status: WorkSlotStatus.DONE, completedAt: now },
  });
}
