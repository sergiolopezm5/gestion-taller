import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { PUSH_NOW } from './push.constants';

export const PUSH_LIMITS = {
  /** `POST /push/subscriptions` por usuario y minuto. */
  SUBSCRIBE_PER_MINUTE: 20,
  /** `POST /push/test` por usuario y minuto. */
  TEST_PER_MINUTE: 5,
  WINDOW_MS: 60 * 1000,
} as const;

export type PushLimitBucket = 'subscribe' | 'test';

const MAX_PER_WINDOW: Record<PushLimitBucket, number> = {
  subscribe: PUSH_LIMITS.SUBSCRIBE_PER_MINUTE,
  test: PUSH_LIMITS.TEST_PER_MINUTE,
};

/**
 * Limitador en memoria por usuario (patrón del asistente, D-100/D-179): ventana deslizante de
 * 60 s, se reinicia con el proceso y no se comparte entre réplicas. Las peticiones rechazadas
 * no consumen cupo. El reloj es inyectable.
 */
@Injectable()
export class PushRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private calls = 0;

  constructor(
    @Optional()
    @Inject(PUSH_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  /** Reserva cupo o lanza 429. */
  acquire(bucket: PushLimitBucket, tenantId: string, userId: string): void {
    const now = this.now();
    if (++this.calls % 500 === 0) this.sweep(now);
    const key = `${bucket}:${tenantId}:${userId}`;
    const list = this.hits.get(key) ?? [];
    let drop = 0;
    while (drop < list.length && list[drop] <= now - PUSH_LIMITS.WINDOW_MS)
      drop++;
    if (drop > 0) list.splice(0, drop);
    if (list.length >= MAX_PER_WINDOW[bucket]) {
      this.hits.set(key, list);
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((list[0] + PUSH_LIMITS.WINDOW_MS - now) / 1000),
      );
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Demasiadas peticiones. Espera un momento.',
          retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    list.push(now);
    this.hits.set(key, list);
  }

  private sweep(now: number) {
    for (const [key, list] of this.hits) {
      if (
        list.length === 0 ||
        list[list.length - 1] <= now - PUSH_LIMITS.WINDOW_MS
      )
        this.hits.delete(key);
    }
  }
}
