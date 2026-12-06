import { Inject, Injectable, Logger } from '@nestjs/common';
import { Agent } from 'https';
import { PrismaService } from '../prisma/prisma.service';
import { PushSendKind, PUSH_SEND_OPTIONS } from './lib/push-kinds';
import { endpointHost, isAllowedPushEndpoint } from './lib/push-endpoint';
import { PushConfig } from './push-config';
import { WEB_PUSH_CLIENT, WebPushClient } from './push.constants';

export const PUSH_CONCURRENCY = 4;
/** Máximo de envíos esperando en la cola en memoria (SEC-38, revisión de T-0037). */
export const PUSH_QUEUE_MAX = 5000;
export const PUSH_TIMEOUT_MS = 10_000;
const DELETE_STATUSES = new Set([404, 410, 403]);

/**
 * Agente HTTPS propio para los envíos push (SEC-38, T-0039). Sin él, `web-push` usa el agente
 * global de Node, que con Node ≥ 22.21 y `NODE_USE_ENV_PROXY=1` (o `--use-env-proxy`) sale por
 * `HTTPS_PROXY`. Un `https.Agent` creado a mano nunca lee el proxy del entorno. Opciones por
 * defecto: el certificado del servicio push se verifica siempre.
 */
export const PUSH_AGENT = new Agent();

export interface PushJob {
  subscription: {
    id: string;
    tenantId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  };
  kind: PushSendKind;
  /** JSON ya serializado (≤ 1 KB). */
  payload: string;
}

/**
 * Cola en memoria (concurrencia 4) y envío con `web-push` (D-260). Nunca lanza hacia fuera: los
 * errores del envío no llegan a la petición. Si el proceso cae, lo encolado se pierde (aceptado).
 *
 * Logs: solo `kind`, `endpointHost`, `statusCode` y número de avisos. Nunca el endpoint, las
 * claves, el payload ni el `WebPushError` (lleva el endpoint y el cuerpo de la respuesta).
 */
@Injectable()
export class PushSenderService {
  private readonly logger = new Logger(PushSenderService.name);
  private readonly queue: PushJob[] = [];
  private running = 0;
  private waiters: Array<() => void> = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: PushConfig,
    @Inject(WEB_PUSH_CLIENT) private readonly client: WebPushClient,
  ) {}

  enqueue(jobs: PushJob[]): void {
    if (!this.config.enabled || jobs.length === 0) return;
    // Tope de memoria: con un servicio push lento y ráfagas de avisos, lo que sobra se pierde
    // (como si cayera el proceso, §6.5). Solo se registra cuántos.
    const room = Math.max(0, PUSH_QUEUE_MAX - this.queue.length);
    if (jobs.length > room)
      this.logger.warn(
        `Cola de avisos push llena: ${jobs.length - room} avisos descartados`,
      );
    if (room === 0) return;
    this.queue.push(...jobs.slice(0, room));
    setImmediate(() => this.pump());
  }

  /** Resuelve cuando la cola está vacía y no hay envíos en curso (tests y apagado ordenado). */
  idle(): Promise<void> {
    if (this.queue.length === 0 && this.running === 0) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  private pump() {
    while (this.running < PUSH_CONCURRENCY && this.queue.length > 0) {
      const job = this.queue.shift();
      this.running++;
      void this.run(job).finally(() => {
        this.running--;
        this.pump();
        if (this.queue.length === 0 && this.running === 0) {
          const done = this.waiters;
          this.waiters = [];
          done.forEach((resolve) => resolve());
        }
      });
    }
  }

  private async run(job: PushJob): Promise<void> {
    try {
      await this.send(job);
    } catch {
      // Ni el mensaje: puede llevar el endpoint. Solo el tipo y el host.
      this.logger.warn(
        `Error interno al enviar un aviso push kind=${job.kind} host=${endpointHost(job.subscription.endpoint)}`,
      );
    }
  }

  private async send(job: PushJob): Promise<void> {
    const { subscription, kind } = job;
    const host = endpointHost(subscription.endpoint);

    // Segunda comprobación de la lista blanca justo antes de salir (D-259, SEC-38).
    if (!isAllowedPushEndpoint(subscription.endpoint)) {
      this.logger.warn(
        `Suscripción push con endpoint no admitido, se borra kind=${kind} host=${host}`,
      );
      await this.remove(subscription);
      return;
    }

    const opts = PUSH_SEND_OPTIONS[kind];
    try {
      await this.client.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        job.payload,
        {
          vapidDetails: this.config.vapidDetails,
          TTL: opts.ttl,
          urgency: opts.urgency,
          timeout: PUSH_TIMEOUT_MS,
          topic: opts.topic,
          agent: PUSH_AGENT,
        },
      );
    } catch (err) {
      const raw = (err as { statusCode?: unknown } | null)?.statusCode;
      const statusCode = typeof raw === 'number' ? raw : undefined;
      await this.onFailure(job, host, statusCode);
      return;
    }
    await this.prisma.pushSubscription.updateMany({
      where: { id: subscription.id, tenantId: subscription.tenantId },
      data: { lastSuccessAt: new Date(), failureCount: 0 },
    });
  }

  private async onFailure(
    job: PushJob,
    host: string,
    statusCode: number | undefined,
  ) {
    const status = statusCode ?? 'sin-respuesta';
    if (statusCode !== undefined && DELETE_STATUSES.has(statusCode)) {
      await this.remove(job.subscription);
      this.logger.log(
        `Suscripción push dada de baja kind=${job.kind} host=${host} statusCode=${status}`,
      );
      return;
    }
    if (statusCode === 400 || statusCode === 413) {
      // Es un fallo nuestro (payload o cabeceras): conviene verlo.
      this.logger.warn(
        `El servicio push rechazó el aviso kind=${job.kind} host=${host} statusCode=${status}`,
      );
    } else {
      this.logger.log(
        `Aviso push no entregado kind=${job.kind} host=${host} statusCode=${status}`,
      );
    }
    await this.prisma.pushSubscription.updateMany({
      where: { id: job.subscription.id, tenantId: job.subscription.tenantId },
      data: { failureCount: { increment: 1 } },
    });
  }

  private async remove(sub: PushJob['subscription']) {
    await this.prisma.pushSubscription.deleteMany({
      where: { id: sub.id, tenantId: sub.tenantId },
    });
  }
}
