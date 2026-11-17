import { Prisma, WorkSlotStatus } from '@prisma/client';
import { TenantPrisma } from '../prisma/tenant-prisma';

/**
 * La fecha de una cita es la de su primera visita con fecha. Se llama tras
 * cualquier cambio de visitas (sin dependencias de Nest para poder usarla desde
 * cualquier módulo).
 */
export async function syncAppointmentWindow(db: Prisma.TransactionClient, tenantId: string, appointmentId: string) {
  const first = await db.workSlot.findFirst({
    where: TenantPrisma.where(tenantId, {
      appointmentId,
      startAt: { not: null },
      status: { not: WorkSlotStatus.CANCELLED },
    }),
    orderBy: { startAt: 'asc' },
    select: { startAt: true, endAt: true },
  });
  if (!first?.startAt || !first.endAt) return;
  await db.appointment.updateMany({
    where: TenantPrisma.where(tenantId, { id: appointmentId }),
    data: { startAt: first.startAt, endAt: first.endAt },
  });
}
