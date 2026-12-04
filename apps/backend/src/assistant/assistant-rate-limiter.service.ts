import { Inject, Injectable, Optional } from '@nestjs/common';
import { ASSISTANT_LIMITS, ASSISTANT_NOW } from './lib/assistant-limits';
import {
  AssistantRateLimitException,
  RateLimitReason,
} from './lib/rate-limit.exception';

export type { RateLimitReason };

export type RateLimitResult =
  | { ok: true; release: () => void }
  | { ok: false; reason: RateLimitReason; retryAfterSeconds: number };

/**
 * Limitador en memoria (D-100): se reinicia con el proceso y no se comparte entre réplicas.
 * Ventanas deslizantes; las peticiones rechazadas no consumen cupo. El reloj es inyectable
 * (`ASSISTANT_NOW`, ms desde epoch) para probarlo sin esperas.
 */
@Injectable()
export class AssistantRateLimiterService {
  private readonly userMinute = new Map<string, number[]>();
  private readonly userDay = new Map<string, number[]>();
  private readonly tenantDay = new Map<string, number[]>();
  private readonly lookupMinute = new Map<string, number[]>();
  private readonly inFlight = new Set<string>();
  private calls = 0;

  constructor(
    @Optional()
    @Inject(ASSISTANT_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Reserva cupo o lanza 429 (con `Retry-After` vía `AssistantErrorsFilter`). Se llama después
   * de validar la petición y antes de contactar con el STT o la IA; quien lo recibe debe
   * llamar a la función devuelta en un `finally`.
   */
  acquire(tenantId: string, userId: string): () => void {
    const result = this.tryAcquire(tenantId, userId);
    if ('reason' in result)
      throw new AssistantRateLimitException(
        result.reason,
        result.retryAfterSeconds,
      );
    return result.release;
  }

  /**
   * Cupo de búsquedas (`lookup`): por usuario y minuto, sin bloqueo de petición en curso y sin
   * tocar el cupo de borradores. Lanza 429 (con `Retry-After` vía `AssistantErrorsFilter`).
   */
  acquireLookup(tenantId: string, userId: string): void {
    const now = this.now();
    const key = `${tenantId}:${userId}`;
    if (++this.calls % 500 === 0) this.sweep(now);
    const list = this.prune(
      this.lookupMinute,
      key,
      now - ASSISTANT_LIMITS.MINUTE_MS,
    );
    if (list.length >= ASSISTANT_LIMITS.LOOKUP_PER_MINUTE) {
      const denied = this.deny(
        'LOOKUP_MINUTE',
        list[0] + ASSISTANT_LIMITS.MINUTE_MS - now,
      );
      if ('reason' in denied)
        throw new AssistantRateLimitException(
          denied.reason,
          denied.retryAfterSeconds,
        );
    }
    list.push(now);
  }

  tryAcquire(tenantId: string, userId: string): RateLimitResult {
    const now = this.now();
    const userKey = `${tenantId}:${userId}`;
    if (++this.calls % 500 === 0) this.sweep(now);

    if (this.inFlight.has(userKey)) {
      return { ok: false, reason: 'IN_FLIGHT', retryAfterSeconds: 1 };
    }
    const minute = this.prune(
      this.userMinute,
      userKey,
      now - ASSISTANT_LIMITS.MINUTE_MS,
    );
    if (minute.length >= ASSISTANT_LIMITS.USER_PER_MINUTE) {
      return this.deny(
        'USER_MINUTE',
        minute[0] + ASSISTANT_LIMITS.MINUTE_MS - now,
      );
    }
    const day = this.prune(
      this.userDay,
      userKey,
      now - ASSISTANT_LIMITS.DAY_MS,
    );
    if (day.length >= ASSISTANT_LIMITS.USER_PER_DAY) {
      return this.deny('USER_DAY', day[0] + ASSISTANT_LIMITS.DAY_MS - now);
    }
    const tenant = this.prune(
      this.tenantDay,
      tenantId,
      now - ASSISTANT_LIMITS.DAY_MS,
    );
    if (tenant.length >= ASSISTANT_LIMITS.TENANT_PER_DAY) {
      return this.deny('TENANT_DAY', tenant[0] + ASSISTANT_LIMITS.DAY_MS - now);
    }

    minute.push(now);
    day.push(now);
    tenant.push(now);
    this.inFlight.add(userKey);
    let released = false;
    return {
      ok: true,
      release: () => {
        if (released) return;
        released = true;
        this.inFlight.delete(userKey);
      },
    };
  }

  private deny(reason: RateLimitReason, waitMs: number): RateLimitResult {
    return {
      ok: false,
      reason,
      retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
    };
  }

  /** Devuelve la lista de la clave sin las marcas anteriores a `from` (y la crea si no existe). */
  private prune(
    store: Map<string, number[]>,
    key: string,
    from: number,
  ): number[] {
    const list = store.get(key) ?? [];
    let drop = 0;
    while (drop < list.length && list[drop] <= from) drop++;
    if (drop > 0) list.splice(0, drop);
    store.set(key, list);
    return list;
  }

  /** Libera las claves sin marcas vigentes para que el mapa no crezca sin límite. */
  private sweep(now: number) {
    for (const [store, window] of [
      [this.userMinute, ASSISTANT_LIMITS.MINUTE_MS],
      [this.lookupMinute, ASSISTANT_LIMITS.MINUTE_MS],
      [this.userDay, ASSISTANT_LIMITS.DAY_MS],
      [this.tenantDay, ASSISTANT_LIMITS.DAY_MS],
    ] as const) {
      for (const [key, list] of store) {
        if (list.length === 0 || list[list.length - 1] <= now - window)
          store.delete(key);
      }
    }
  }
}
