import { Inject, Injectable, Optional } from '@nestjs/common';
import { FluidsRateLimitException } from './fluids-rate-limit.exception';
import { FLUIDS_LIMITS, FLUIDS_NOW } from './lib/fluid-profile.types';

/**
 * Limitador en memoria (D-100): se reinicia con el proceso y no se comparte entre réplicas.
 * - Cupo por taller: 30 operaciones (lookup + select) por hora, en ventana deslizante. Lo
 *   rechazado no consume cupo. Las descargas de imágenes tienen un cubo aparte (60 por hora).
 * - Concurrencia global de salida: como mucho 2 llamadas a terceros a la vez; el resto espera
 *   en cola. El reloj es inyectable (`FLUIDS_NOW`) para probarlo sin esperas.
 */
@Injectable()
export class FluidsLimiterService {
  private readonly perTenant = new Map<string, number[]>();
  private readonly imagesPerTenant = new Map<string, number[]>();
  private active = 0;
  private readonly queue: Array<() => void> = [];
  private imageActive = 0;
  private readonly imageQueue: Array<() => void> = [];
  private calls = 0;

  constructor(
    @Optional()
    @Inject(FLUIDS_NOW)
    private readonly now: () => number = Date.now,
  ) {}

  /** Reserva una operación del taller o lanza 429 (`FLUIDS_RATE_LIMITED`). */
  acquire(tenantId: string): void {
    this.take(this.perTenant, tenantId, FLUIDS_LIMITS.PER_TENANT_HOUR);
  }

  /**
   * Reserva una descarga nueva de imagen del taller (cubo propio, 60 por hora): servir lo ya
   * guardado no pasa por aquí.
   */
  acquireImage(tenantId: string): void {
    this.take(
      this.imagesPerTenant,
      tenantId,
      FLUIDS_LIMITS.IMAGES_PER_TENANT_HOUR,
    );
  }

  /** `true` si ya hay una descarga de imagen en curso y la cola de espera está llena. */
  imageQueueFull(): boolean {
    return (
      this.imageActive >= FLUIDS_LIMITS.IMAGE_MAX_CONCURRENT &&
      this.imageQueue.length >= FLUIDS_LIMITS.IMAGE_MAX_QUEUE
    );
  }

  /**
   * Como `run`, pero con el semáforo de imágenes (1 a la vez, cola de 8): una avalancha de
   * descargas no deja sin hueco a lookup y select. Quien llama comprueba antes `imageQueueFull`.
   */
  async runImage<T>(fn: () => Promise<T>): Promise<T> {
    if (this.imageActive >= FLUIDS_LIMITS.IMAGE_MAX_CONCURRENT) {
      await new Promise<void>((resolve) => this.imageQueue.push(resolve));
    } else {
      this.imageActive += 1;
    }
    try {
      return await fn();
    } finally {
      const next = this.imageQueue.shift();
      if (next) next();
      else this.imageActive -= 1;
    }
  }

  private take(map: Map<string, number[]>, key: string, max: number): void {
    const now = this.now();
    if (++this.calls % 200 === 0) this.sweep(now);
    const since = now - FLUIDS_LIMITS.HOUR_MS;
    const list = (map.get(key) ?? []).filter((t) => t > since);
    if (list.length >= max) {
      map.set(key, list);
      throw new FluidsRateLimitException(
        Math.max(1, Math.ceil((list[0] + FLUIDS_LIMITS.HOUR_MS - now) / 1000)),
      );
    }
    list.push(now);
    map.set(key, list);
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
    for (const map of [this.perTenant, this.imagesPerTenant]) {
      for (const [key, list] of map) {
        if (!list.some((t) => t > since)) map.delete(key);
      }
    }
  }
}
