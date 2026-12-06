import { HttpStatus } from '@nestjs/common';
import { LogoRetryAfterException } from './rate-limiters';

/**
 * Semáforo de 1: las tareas se ejecutan una detrás de otra, en orden de llegada. Una tarea que
 * falla no bloquea a las siguientes.
 */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.catch(() => undefined);
    return result;
  }
}

/** Trabajos (en curso + en espera) que admite la cola del logo en un proceso (SEC-36, T-0039). */
export const LOGO_QUEUE_MAX = 8;
export const LOGO_BUSY_RETRY_SECONDS = 10;
export const MSG_LOGO_TENANT_BUSY =
  'Ya se está procesando un logo de este taller. Inténtalo de nuevo en unos segundos';
export const MSG_LOGO_QUEUE_FULL =
  'El servidor está procesando otros logos. Inténtalo de nuevo en unos segundos';

/**
 * Cola del procesado del logo (SEC-36): semáforo de 1 por proceso con un tope de trabajos y como
 * mucho uno por taller (en curso o en espera). Así un taller no puede llenar la cola ni retrasar
 * a los demás, y la memoria retenida (buffers de 2 MB) queda acotada.
 */
export class LogoProcessingGate {
  private readonly queue = new SerialQueue();
  private readonly tenants = new Set<string>();
  private pending = 0;

  constructor(private readonly maxPending = LOGO_QUEUE_MAX) {}

  /** Lanza 429 si el taller ya tiene un logo en la cola y 503 si la cola está llena. */
  assertAvailable(tenantId: string): void {
    if (this.tenants.has(tenantId)) {
      throw new LogoRetryAfterException(
        HttpStatus.TOO_MANY_REQUESTS,
        MSG_LOGO_TENANT_BUSY,
        LOGO_BUSY_RETRY_SECONDS,
      );
    }
    if (this.pending >= this.maxPending) {
      throw new LogoRetryAfterException(
        HttpStatus.SERVICE_UNAVAILABLE,
        MSG_LOGO_QUEUE_FULL,
        LOGO_BUSY_RETRY_SECONDS,
      );
    }
  }

  /** Reserva el hueco de forma síncrona (o lanza) y encola la tarea. */
  run<T>(tenantId: string, task: () => Promise<T>): Promise<T> {
    this.assertAvailable(tenantId);
    this.tenants.add(tenantId);
    this.pending += 1;
    return this.queue.run(task).finally(() => {
      this.tenants.delete(tenantId);
      this.pending -= 1;
    });
  }
}
