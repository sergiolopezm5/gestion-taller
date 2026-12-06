import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  AgendaEventType,
  PushKind,
  Role,
  WorkOrderStatus,
} from '@prisma/client';
import {
  defaultWeeklySchedule,
  parseWeeklySchedule,
} from '../capacity/weekly-schedule';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { canHaveStatusAlert } from '../work-orders/lib/status-alert';
import { isShopOpenAt } from './lib/shop-open';
import { PushService } from './push.service';

/** Un cruce solo se avisa si ocurrió hace menos de esto: evita avalanchas al activar el límite. */
export const STATUS_ALERT_WINDOW_MS = 72 * 60 * 60 * 1000;
const RECIPIENT_ROLES: Role[] = [
  Role.ADMIN,
  Role.SUPERADMIN,
  Role.RECEPTIONIST,
];

/**
 * Aviso por tiempo en estado (§6.6, D-239, D-267). Cada 5 minutos busca las OT que han cruzado
 * el límite de su columna y avisa a administración y recepción, una sola vez por cruce
 * (OT + entrada en el estado, `WorkOrderStatusAlertPush`). Con el taller cerrado no hace nada
 * ni registra cruces: se avisa en la primera pasada con el taller abierto.
 */
@Injectable()
export class PushStatusAlertService {
  private readonly logger = new Logger(PushStatusAlertService.name);
  private running = false;
  /** Reloj inyectable para los tests. */
  now: () => Date = () => new Date();

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  @Cron('*/5 * * * *', { name: 'push-status-alerts' })
  async handleCron(): Promise<void> {
    if (!this.push.enabled || this.running) return;
    this.running = true;
    try {
      await this.run(this.now());
    } catch {
      // Sin datos: ni ids ni mensajes originales.
      this.logger.error(
        'No se pudieron procesar los avisos por tiempo en estado',
      );
    } finally {
      this.running = false;
    }
  }

  /** Una pasada. Devuelve cuántos cruces nuevos se avisaron (para logs y tests). */
  async run(now: Date): Promise<number> {
    // Única consulta sin tenant: mantenimiento que solo lee límites por columna, como
    // `assistant/assistant-cleanup.service.ts`. Todo lo demás va por tenant.
    const columns = (
      await this.prisma.workOrderColumn.findMany({
        where: { alertAfterMinutes: { not: null } },
        select: { tenantId: true, mappedStatus: true, alertAfterMinutes: true },
      })
    ).filter((c) => canHaveStatusAlert(c.mappedStatus));

    // Mismo criterio que el dashboard: un límite por estado (la última columna manda).
    const byTenant = new Map<string, Map<WorkOrderStatus, number>>();
    for (const c of columns) {
      const limits = byTenant.get(c.tenantId) ?? new Map();
      limits.set(c.mappedStatus, c.alertAfterMinutes as number);
      byTenant.set(c.tenantId, limits);
    }

    let notified = 0;
    for (const [tenantId, limits] of byTenant) {
      try {
        notified += await this.runTenant(tenantId, limits, now);
      } catch {
        this.logger.error(
          'No se pudieron procesar los avisos por tiempo en estado de un taller',
        );
      }
    }
    return notified;
  }

  private async runTenant(
    tenantId: string,
    limits: Map<WorkOrderStatus, number>,
    now: Date,
  ): Promise<number> {
    // Primero el horario: cerrado = ni se avisa ni se registra el cruce.
    if (!(await this.isOpen(tenantId, now))) return 0;

    const orders = await this.prisma.workOrder.findMany({
      where: TenantPrisma.where(tenantId, {
        invoicedAt: null,
        OR: [...limits].map(([status, limit]) => ({
          status,
          statusChangedAt: {
            lte: new Date(now.getTime() - limit * 60_000),
            gt: new Date(
              now.getTime() - limit * 60_000 - STATUS_ALERT_WINDOW_MS,
            ),
          },
        })),
      }),
      select: { id: true, statusChangedAt: true },
    });
    if (orders.length === 0) return 0;

    // Solo las filas que se insertan ahora son cruces nuevos.
    const fresh =
      await this.prisma.workOrderStatusAlertPush.createManyAndReturn({
        data: orders.map((o) => ({
          tenantId,
          workOrderId: o.id,
          statusChangedAt: o.statusChangedAt,
        })),
        skipDuplicates: true,
        select: { workOrderId: true },
      });
    if (fresh.length === 0) return 0;

    const recipients = await this.prisma.user.findMany({
      where: TenantPrisma.where(tenantId, { role: { in: RECIPIENT_ROLES } }),
      select: { id: true },
    });
    this.push.enqueueBatch(
      tenantId,
      fresh.map((row) => ({
        tenantId,
        kind: PushKind.STATUS_TIME_ALERT,
        recipientUserIds: recipients.map((u) => u.id),
        target: { workOrderId: row.workOrderId },
      })),
    );
    return fresh.length;
  }

  /** Horario semanal y zona del taller (como la capacidad) y cierres puntuales (festivos). */
  private async isOpen(tenantId: string, now: Date): Promise<boolean> {
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: {
        timeZone: true,
        weeklySchedule: true,
        workdayStartTime: true,
        workdayEndTime: true,
      },
    });
    const schedule = parseWeeklySchedule(
      settings?.weeklySchedule,
      defaultWeeklySchedule(
        settings?.workdayStartTime ?? '08:00',
        settings?.workdayEndTime ?? '18:00',
      ),
    );
    if (!isShopOpenAt(schedule, settings?.timeZone ?? 'Europe/Madrid', now))
      return false;
    const closure = await this.prisma.agendaEvent.findFirst({
      where: TenantPrisma.where(tenantId, {
        eventType: AgendaEventType.CLOSURE,
        appointment: null,
        startAt: { lte: now },
        endAt: { gt: now },
      }),
      select: { id: true },
    });
    return !closure;
  }
}
