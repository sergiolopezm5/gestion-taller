import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AssistantCleanupService {
  private readonly logger = new Logger(AssistantCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Borra los borradores caducados de todos los talleres. Es el único acceso sin `tenantId`
   * del módulo: es una tarea de mantenimiento que borra por `expiresAt` sin leer el contenido.
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'assistant-draft-cleanup' })
  async handleCron(): Promise<void> {
    try {
      await this.deleteExpired();
    } catch {
      this.logger.error(
        'No se pudieron borrar los borradores caducados del asistente',
      );
    }
  }

  async deleteExpired(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.assistantDraft.deleteMany({
      where: { expiresAt: { lte: now } },
    });
    if (count > 0)
      this.logger.log(`Borradores del asistente caducados borrados: ${count}`);
    return count;
  }
}
