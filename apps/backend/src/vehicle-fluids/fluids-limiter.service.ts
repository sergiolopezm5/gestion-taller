import { Inject, Injectable, Optional } from '@nestjs/common';
import { FluidsRateLimitException } from './fluids-rate-limit.exception';
import {
  FLUIDS_LIMITS,
  FLUIDS_NOW,
  FluidsSourceError,
} from './lib/fluid-profile.types';

interface Waiter {
  resolve: () => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Limitador en memoria (D-100): se reinicia con el proceso y no se comparte entre réplicas.
 * - Cupo por taller: 30 operaciones (lookup + select) por hora, en ventana deslizante. El 429
 *   no consume cupo; una operación ya reservada que luego no sale (cola del taller llena o 10 s
 *   de espera) sí lo gasta, y solo afecta a ese taller. Las descargas de imágenes tienen un cubo aparte (60 por hora).
 * - Búsquedas por matrícula de fuentes con límite diario (`plateSearchesPerTenantDay`): cubo
 *   por (taller, fuente) en 24 h.
 * - Concurrencia de salida: 2 llamadas a terceros a la vez en total y 1 por taller; el resto
 *   espera en la cola de su taller (ver `run`). El reloj es inyectable (`FLUIDS_NOW`) para probarlo sin esperas.
 */
@Injectable()
export class FluidsLimiterService {
  private readonly perTenant = new Map<string, number[]>();
  /** Búsquedas por matrícula por (taller, fuente) en 24 h. */
  private readonly plateSearches = new Map<string, number[]>();
  private readonly imagesPerTenant = new Map<string, number[]>();
  private active = 0;
  private readonly activeByTenant = new Map<string, number>();
  private readonly tenantQueues = new Map<string, Waiter[]>();
  /** Talleres con cola, en orden de turno. */
  private readonly rotation: string[] = [];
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
   * Cubo diario por (taller, fuente) de búsquedas por matrícula (ventana deslizante de 24 h, en
   * memoria). `peekPlateSearch` solo mira; `takePlateSearch` consume y devuelve `false` si no
   * queda cupo. Es independiente del cupo horario y no lanza 429: quien llama trata el `false`
   * como fuente no disponible para ese taller.
   */
  peekPlateSearch(tenantId: string, source: string, max: number): boolean {
    return this.plateWindow(tenantId, source).length < max;
  }

  takePlateSearch(tenantId: string, source: string, max: number): boolean {
    const list = this.plateWindow(tenantId, source);
    if (list.length >= max) return false;
    list.push(this.now());
    this.plateSearches.set(`${tenantId}:${source}`, list);
    return true;
  }

  private plateWindow(tenantId: string, source: string): number[] {
    const now = this.now();
    if (++this.calls % 200 === 0) this.sweep(now);
    const since = now - FLUIDS_LIMITS.DAY_MS;
    return (this.plateSearches.get(`${tenantId}:${source}`) ?? []).filter(
      (t) => t > since,
    );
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

  /**
   * Ejecuta `fn` respetando la concurrencia de salida: 2 a la vez en todo el proceso y como mucho
   * 1 por taller. Cada taller tiene su cola (3 entradas como máximo; si está llena, `UNAVAILABLE`
   * al momento) y al liberarse un hueco se atiende por turno rotatorio entre talleres, de modo
   * que uno que lanza muchas operaciones no adelanta a los demás. Esperar más de 10 s en cola da
   * `TIMEOUT` y la entrada sale de la cola sin ejecutarse. `tenantId` siempre del JWT.
   */
  async run<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
    await this.acquireSlot(tenantId);
    try {
      return await fn();
    } finally {
      this.releaseSlot(tenantId);
    }
  }

  private acquireSlot(tenantId: string): Promise<void> {
    const queue = this.tenantQueues.get(tenantId);
    if (!queue?.length && this.canStart(tenantId)) {
      this.start(tenantId);
      return Promise.resolve();
    }
    if ((queue?.length ?? 0) >= FLUIDS_LIMITS.MAX_QUEUE_PER_TENANT)
      return Promise.reject(new FluidsSourceError('UNAVAILABLE'));
    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        resolve,
        timer: setTimeout(() => {
          const list = this.tenantQueues.get(tenantId);
          const i = list?.indexOf(waiter) ?? -1;
          if (list && i >= 0) {
            list.splice(i, 1);
            if (list.length === 0) this.forget(tenantId);
          }
          reject(new FluidsSourceError('TIMEOUT'));
        }, FLUIDS_LIMITS.QUEUE_WAIT_MS),
      };
      const list = this.tenantQueues.get(tenantId) ?? [];
      list.push(waiter);
      this.tenantQueues.set(tenantId, list);
      if (!this.rotation.includes(tenantId)) this.rotation.push(tenantId);
    });
  }

  private canStart(tenantId: string): boolean {
    return (
      this.active < FLUIDS_LIMITS.MAX_CONCURRENT &&
      (this.activeByTenant.get(tenantId) ?? 0) <
        FLUIDS_LIMITS.MAX_CONCURRENT_PER_TENANT
    );
  }

  private start(tenantId: string): void {
    this.active += 1;
    this.activeByTenant.set(
      tenantId,
      (this.activeByTenant.get(tenantId) ?? 0) + 1,
    );
  }

  private releaseSlot(tenantId: string): void {
    this.active -= 1;
    const left = (this.activeByTenant.get(tenantId) ?? 1) - 1;
    if (left > 0) this.activeByTenant.set(tenantId, left);
    else this.activeByTenant.delete(tenantId);
    this.dispatch();
  }

  /** Reparte los huecos libres por turno rotatorio entre los talleres con cola. */
  private dispatch(): void {
    let scanned = 0;
    while (
      this.active < FLUIDS_LIMITS.MAX_CONCURRENT &&
      scanned < this.rotation.length
    ) {
      const tenantId = this.rotation.shift() as string;
      const list = this.tenantQueues.get(tenantId);
      if (!list?.length) {
        this.tenantQueues.delete(tenantId);
        continue;
      }
      if (!this.canStart(tenantId)) {
        this.rotation.push(tenantId);
        scanned += 1;
        continue;
      }
      const waiter = list.shift() as Waiter;
      clearTimeout(waiter.timer);
      this.start(tenantId);
      if (list.length > 0) this.rotation.push(tenantId);
      else this.tenantQueues.delete(tenantId);
      scanned = 0;
      waiter.resolve();
    }
  }

  private forget(tenantId: string): void {
    this.tenantQueues.delete(tenantId);
    const i = this.rotation.indexOf(tenantId);
    if (i >= 0) this.rotation.splice(i, 1);
  }

  private sweep(now: number) {
    const since = now - FLUIDS_LIMITS.HOUR_MS;
    for (const map of [this.perTenant, this.imagesPerTenant]) {
      for (const [key, list] of map) {
        if (!list.some((t) => t > since)) map.delete(key);
      }
    }
    const day = now - FLUIDS_LIMITS.DAY_MS;
    for (const [key, list] of this.plateSearches) {
      if (!list.some((t) => t > day)) this.plateSearches.delete(key);
    }
  }
}
