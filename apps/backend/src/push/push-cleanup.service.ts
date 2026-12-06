import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

export const ALERT_RETENTION_DAYS = 90;
export const FAILED_SUBSCRIPTION_DAYS = 30;
export const FAILED_SUBSCRIPTION_MIN_FAILURES = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class PushCleanupService {
  private readonly logger = new Logger(PushCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Mantenimiento diario (§6.7, D-262, D-263). Es una tarea sin tenant, como
   * `assistant-cleanup.service.ts`: borra por antigüedad y por fallos sin leer contenido ni
   * enviar nada, así que corre aunque no haya VAPID.
   */
  @Cron('30 3 * * *', { name: 'push-cleanup' })
  async handleCron(): Promise<void> {
    try {
      await this.cleanup();
    } catch {
      this.logger.error('No se pudo limpiar los datos de avisos push');
    }
  }

  async cleanup(now: Date = new Date()): Promise<{
    alerts: number;
    subscriptions: number;
  }> {
    const alertCut = new Date(now.getTime() - ALERT_RETENTION_DAYS * DAY_MS);
    const failedCut = new Date(
      now.getTime() - FAILED_SUBSCRIPTION_DAYS * DAY_MS,
    );
    const alerts = await this.prisma.workOrderStatusAlertPush.deleteMany({
      where: { notifiedAt: { lt: alertCut } },
    });
    const subscriptions = await this.prisma.pushSubscription.deleteMany({
      where: {
        failureCount: { gte: FAILED_SUBSCRIPTION_MIN_FAILURES },
        OR: [
          { lastSuccessAt: { lt: failedCut } },
          { lastSuccessAt: null, createdAt: { lt: failedCut } },
        ],
      },
    });
    if (alerts.count > 0 || subscriptions.count > 0)
      this.logger.log(
        `Limpieza de avisos push: cruces ${alerts.count}, suscripciones ${subscriptions.count}`,
      );
    return { alerts: alerts.count, subscriptions: subscriptions.count };
  }
}
