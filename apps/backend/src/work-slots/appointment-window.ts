import { Prisma, WorkSlotStatus } from '@prisma/client';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  dateOnlyToDb,
  dbToDateOnly,
  utcToZoned,
  zonedToUtc,
} from '../common/time/zoned-time';

/**
 * Elige la visita que da la ventana de la cita (sin dependencias de Nest).
 * Gana la visita más temprana por día y, en el mismo día, la que tiene hora.
 */
export function pickWindowVisit<
  V extends { startAt: Date | null; scheduledDate: Date | null },
>(visits: V[], timeZone: string): V | null {
  const keyed = visits
    .filter((visit) => visit.startAt || visit.scheduledDate)
    .map((visit) => ({
      visit,
      day: visit.startAt
        ? utcToZoned(visit.startAt, timeZone).date
        : dbToDateOnly(visit.scheduledDate!),
      timed: Boolean(visit.startAt),
    }));
  keyed.sort((a, b) => {
    if (a.day !== b.day) return a.day < b.day ? -1 : 1;
    if (a.timed !== b.timed) return a.timed ? -1 : 1;
    return (
      (a.visit.startAt?.getTime() ?? 0) - (b.visit.startAt?.getTime() ?? 0)
    );
  });
  return keyed[0]?.visit ?? null;
}

/**
 * La fecha de una cita es la de su primera visita con fecha (con hora o solo
 * con día). Se llama tras cualquier cambio de visitas.
 *
 * Si esa visita no tiene hora, la cita queda a las 00:00 locales del taller,
 * con `endAt = startAt + duración` y `scheduledDate` con el día.
 */
export async function syncAppointmentWindow(
  db: Prisma.TransactionClient,
  tenantId: string,
  appointmentId: string,
) {
  const base = { appointmentId, status: { not: WorkSlotStatus.CANCELLED } };
  const select = {
    startAt: true,
    endAt: true,
    scheduledDate: true,
    durationMinutes: true,
  } as const;
  const [timed, dayOnlyRow] = await Promise.all([
    db.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, { ...base, startAt: { not: null } }),
      orderBy: { startAt: 'asc' },
      select,
    }),
    db.workSlot.findFirst({
      where: TenantPrisma.where(tenantId, {
        ...base,
        startAt: null,
        scheduledDate: { not: null },
      }),
      orderBy: { scheduledDate: 'asc' },
      select,
    }),
  ]);
  const dayOnly =
    dayOnlyRow && !dayOnlyRow.startAt && dayOnlyRow.scheduledDate
      ? dayOnlyRow
      : null;
  if (!timed && !dayOnly) {
    // Sin visitas con hora ni día: deja de ser "de día sin hora" (startAt queda como estaba, igual que siempre).
    await db.appointment.updateMany({
      where: TenantPrisma.where(tenantId, {
        id: appointmentId,
        scheduledDate: { not: null },
      }),
      data: { scheduledDate: null },
    });
    return;
  }

  // La zona solo hace falta para comparar días o para fijar las 00:00 locales.
  const settings = dayOnly
    ? await db.tenantSettings.findUnique({
        where: { tenantId },
        select: { timeZone: true },
      })
    : null;
  const timeZone = settings?.timeZone ?? 'Europe/Madrid';
  const first = pickWindowVisit(
    [timed, dayOnly].filter((visit): visit is NonNullable<typeof visit> =>
      Boolean(visit),
    ),
    timeZone,
  );
  if (!first) return;

  if (first.startAt) {
    if (!first.endAt) return;
    await db.appointment.updateMany({
      where: TenantPrisma.where(tenantId, { id: appointmentId }),
      data: { startAt: first.startAt, endAt: first.endAt, scheduledDate: null },
    });
    return;
  }
  const date = dbToDateOnly(first.scheduledDate!);
  const startAt = zonedToUtc(date, 0, timeZone);
  await db.appointment.updateMany({
    where: TenantPrisma.where(tenantId, { id: appointmentId }),
    data: {
      startAt,
      endAt: new Date(startAt.getTime() + first.durationMinutes * 60_000),
      scheduledDate: dateOnlyToDb(date),
    },
  });
}
