import { Inject, Injectable, Optional } from '@nestjs/common';
import { FluidsRateLimitException } from './fluids-rate-limit.exception';
import { FLUIDS_LIMITS, FLUIDS_NOW } from './lib/fluid-profile.types';

/**
 * Limitador en memoria (D-100): se reinicia con el proceso y no se comparte entre réplicas.
 * - Cupo por taller: 30 operaciones (lookup + select) por hora, en ventana deslizante. Lo
 *   rechazado no consume cupo.
 * - Concurrencia global de salida: como mucho 2 llamadas a terceros a la vez; el resto espera
 *   en cola. El reloj es inyectable (`FLUIDS_NOW`) para probarlo sin esperas.
 */
@Injectable()
export class FluidsLimiterService {
  private readonly perTenant = new Map<string, number[]>();
  private active = 0;
  private readonly queue: Array<() => void> = [];
  private calls = 0;

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  /** Reserva una operación del taller o lanza 429 (`FLUIDS_RATE_LIMITED`). */
  acquire(tenantId: string): void {
    const now = this.now();
    if (++this.calls % 200 === 0) this.sweep(now);
    const since = now - FLUIDS_LIMITS.HOUR_MS;
    const list = (this.perTenant.get(tenantId) ?? []).filter((t) => t > since);
    if (list.length >= FLUIDS_LIMITS.PER_TENANT_HOUR) {
      this.perTenant.set(tenantId, list);
      throw new FluidsRateLimitException(
        Math.max(1, Math.ceil((list[0] + FLUIDS_LIMITS.HOUR_MS - now) / 1000)),
      );
    }
    list.push(now);
    this.perTenant.set(tenantId, list);
  }

  /** Ejecuta `fn` respetando la concurrencia global de salida. */
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= FLUIDS_LIMITS.MAX_CONCURRENT) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    } else {
      this.active += 1;
    }
    try {
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next)
        next(); // el hueco pasa directo al siguiente de la cola
      else this.active -= 1;
    }
  }

  private sweep(now: number) {
    const since = now - FLUIDS_LIMITS.HOUR_MS;
    for (const [key, list] of this.perTenant) {
      if (!list.some((t) => t > since)) this.perTenant.delete(key);
    }
  }
}
