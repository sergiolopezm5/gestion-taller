import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AuthSessionsService } from './auth-sessions.service';

@Injectable()
export class AuthSessionsCleanupService {
  private readonly logger = new Logger(AuthSessionsCleanupService.name);

  constructor(private readonly sessions: AuthSessionsService) {}

  /**
   * Mantenimiento diario (T-0064). Tarea sin tenant, como `push-cleanup`: borra las sesiones con
   * `expiresAt` o `revokedAt` de hace más de 7 días. Nunca por `rotatedAt`.
   */
  @Cron('45 3 * * *', { name: 'auth-sessions-cleanup' })
  async handleCron(): Promise<void> {
    try {
      const count = await this.sessions.deleteStale();
      if (count > 0) this.logger.log(`Sesiones antiguas borradas: ${count}`);
    } catch {
      this.logger.error('No se pudieron limpiar las sesiones antiguas');
    }
  }
}
