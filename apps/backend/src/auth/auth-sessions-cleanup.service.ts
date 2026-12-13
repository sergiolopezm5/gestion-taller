import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AuthSessionsService } from './auth-sessions.service';
import { LoginThrottleService } from './login-throttle.service';

@Injectable()
export class AuthSessionsCleanupService {
  private readonly logger = new Logger(AuthSessionsCleanupService.name);

  constructor(
    private readonly sessions: AuthSessionsService,
    private readonly throttle: LoginThrottleService,
  ) {}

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

  /** Contadores de login (T-0042): borra los de hace más de 24 h sin bloqueo vigente. */
  @Cron('50 3 * * *', { name: 'login-throttle-cleanup' })
  async handleThrottleCron(): Promise<void> {
    try {
      const count = await this.throttle.deleteStale();
      if (count > 0) this.logger.log(`Contadores de login borrados: ${count}`);
    } catch {
      this.logger.error('No se pudieron limpiar los contadores de login');
    }
  }
}
