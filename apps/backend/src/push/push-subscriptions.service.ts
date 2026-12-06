import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SubscribePushDto } from './dto/subscribe-push.dto';
import { deriveDeviceLabel } from './lib/device-label';
import { endpointHost, normalizePushEndpoint } from './lib/push-endpoint';
import { PushConfig } from './push-config';
import { PushRateLimiter } from './push-rate-limiter.service';
import { PushSenderService } from './push-sender.service';
import { PushService } from './push.service';

export const MAX_SUBSCRIPTIONS_PER_USER = 10;
const NOT_CONFIGURED = 'Los avisos no están configurados en este servidor';

export interface PushDeviceView {
  id: string;
  deviceLabel: string | null;
  createdAt: Date;
  lastSuccessAt: Date | null;
  current: boolean;
}

@Injectable()
export class PushSubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: PushConfig,
    private readonly limiter: PushRateLimiter,
    private readonly push: PushService,
    private readonly sender: PushSenderService,
  ) {}

  getConfig() {
    return {
      enabled: this.config.enabled,
      vapidPublicKey: this.config.enabled ? this.config.vapidPublicKey : null,
    };
  }

  async subscribe(
    tenantId: string,
    userId: string,
    dto: SubscribePushDto,
    userAgent: string | undefined,
  ): Promise<{ ok: true }> {
    this.assertEnabled();
    this.limiter.acquire('subscribe', tenantId, userId);

    // SEC-05: un JWT vivo de un usuario borrado no puede suscribirse.
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: { id: true },
    });
    if (!user) throw new UnauthorizedException('Sesión no válida');

    // Se guarda y se envía solo la forma canónica (SEC-38): el parser de `web-push` y el de la
    // lista blanca leen el mismo host, y las variantes de escritura caen en la misma fila.
    const endpoint = normalizePushEndpoint(dto.endpoint);
    if (!endpoint)
      throw new BadRequestException('Servicio de avisos no admitido');

    await this.upsertByEndpoint(
      tenantId,
      userId,
      { ...dto, endpoint },
      userAgent,
    );
    await this.trimOldest(tenantId, userId);
    return { ok: true };
  }

  /**
   * Upsert por `endpoint` (D-270, SEC-40). EXCEPCIÓN ACOTADA al invariante de tenant: es la
   * única consulta de push sin `tenantId`, porque el endpoint es único en todo el sistema y un
   * mismo navegador puede pasar de un usuario o taller a otro. Solo se reasigna si `p256dh` y
   * `auth` coinciden con los guardados (quien conoce el endpoint pero no las claves no puede
   * secuestrarlo: 409). Resistente a carrera: el unique de `endpoint` decide y se reintenta.
   */
  private async upsertByEndpoint(
    tenantId: string,
    userId: string,
    dto: SubscribePushDto,
    userAgent: string | undefined,
  ): Promise<void> {
    const { endpoint, keys } = dto;
    const deviceLabel = deriveDeviceLabel(userAgent);
    const host = endpointHost(endpoint);

    for (let attempt = 0; attempt < 3; attempt++) {
      const existing = await this.prisma.pushSubscription.findUnique({
        where: { endpoint },
        select: { id: true, userId: true, p256dh: true, auth: true },
      });

      if (!existing) {
        try {
          await this.prisma.pushSubscription.create({
            data: {
              tenantId,
              userId,
              endpoint,
              endpointHost: host,
              p256dh: keys.p256dh,
              auth: keys.auth,
              deviceLabel,
            },
          });
          return;
        } catch (err) {
          if (isUniqueViolation(err)) continue; // otro proceso lo creó: relee
          throw err;
        }
      }

      if (existing.userId === userId) {
        // Mismo usuario (y por tanto mismo taller): actualiza claves y etiqueta.
        const { count } = await this.prisma.pushSubscription.updateMany({
          where: { endpoint, userId, tenantId },
          data: { p256dh: keys.p256dh, auth: keys.auth, deviceLabel },
        });
        if (count === 1) return;
        continue; // se borró entre medias: relee
      }

      if (existing.p256dh !== keys.p256dh || existing.auth !== keys.auth)
        throw new ConflictException(
          'Este dispositivo está registrado con otras claves. Vuelve a activar los avisos',
        );

      // Dispositivo compartido: pasa al usuario y taller actuales. El `where` repite las
      // claves para que, si cambiaron entre la lectura y la escritura, no se reasigne.
      const { count } = await this.prisma.pushSubscription.updateMany({
        where: { endpoint, p256dh: keys.p256dh, auth: keys.auth },
        data: {
          tenantId,
          userId,
          endpointHost: host,
          deviceLabel,
          failureCount: 0,
          lastSuccessAt: null,
          // El nuevo dueño no ve cuándo lo registró el anterior (otro usuario u otro taller).
          createdAt: new Date(),
        },
      });
      if (count === 1) return;
    }
    throw new ConflictException(
      'No se pudo registrar el dispositivo. Inténtalo de nuevo',
    );
  }

  /** Máximo 10 por usuario: se borran las de `updatedAt` más antiguo. */
  private async trimOldest(tenantId: string, userId: string): Promise<void> {
    const rows = await this.prisma.pushSubscription.findMany({
      where: { tenantId, userId },
      orderBy: { updatedAt: 'asc' },
      select: { id: true },
    });
    const excess = rows.length - MAX_SUBSCRIPTIONS_PER_USER;
    if (excess <= 0) return;
    await this.prisma.pushSubscription.deleteMany({
      where: {
        tenantId,
        userId,
        id: { in: rows.slice(0, excess).map((r) => r.id) },
      },
    });
  }

  /** Idempotente: siempre `{ ok: true }`. */
  async unsubscribe(
    tenantId: string,
    userId: string,
    endpoint: string,
  ): Promise<{ ok: true }> {
    await this.prisma.pushSubscription.deleteMany({
      where: {
        tenantId,
        userId,
        endpoint: normalizePushEndpoint(endpoint) ?? endpoint,
      },
    });
    return { ok: true };
  }

  /** Dispositivos del propio usuario. Nunca el endpoint ni las claves. */
  async list(
    tenantId: string,
    userId: string,
    endpointHash?: string,
  ): Promise<PushDeviceView[]> {
    const rows = await this.prisma.pushSubscription.findMany({
      where: { tenantId, userId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        endpoint: true, // solo para calcular `current`; no sale de aquí
        deviceLabel: true,
        createdAt: true,
        lastSuccessAt: true,
      },
    });
    const wanted = endpointHash?.toLowerCase();
    return rows.map((r) => ({
      id: r.id,
      deviceLabel: r.deviceLabel,
      createdAt: r.createdAt,
      lastSuccessAt: r.lastSuccessAt,
      current:
        !!wanted &&
        createHash('sha256').update(r.endpoint).digest('hex') === wanted,
    }));
  }

  async removeOne(
    tenantId: string,
    userId: string,
    id: string,
  ): Promise<{ ok: true }> {
    const row = await this.prisma.pushSubscription.findFirst({
      where: { id, tenantId, userId },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('Dispositivo no encontrado');
    await this.prisma.pushSubscription.deleteMany({
      where: { id: row.id, tenantId, userId },
    });
    return { ok: true };
  }

  async removeAll(tenantId: string, userId: string): Promise<{ ok: true }> {
    await this.prisma.pushSubscription.deleteMany({
      where: { tenantId, userId },
    });
    return { ok: true };
  }

  /** Aviso de prueba a los dispositivos del propio usuario. No pasa por el filtro del actor. */
  async sendTest(tenantId: string, userId: string): Promise<{ sent: number }> {
    this.assertEnabled();
    this.limiter.acquire('test', tenantId, userId);
    const subs = await this.prisma.pushSubscription.findMany({
      where: { tenantId, userId },
      select: {
        id: true,
        tenantId: true,
        endpoint: true,
        p256dh: true,
        auth: true,
      },
    });
    if (subs.length === 0) return { sent: 0 };
    const icon = await this.push.iconFor(tenantId);
    const payload = this.push.payload('TEST', 1, [], icon);
    this.sender.enqueue(
      subs.map((subscription) => ({ subscription, kind: 'TEST', payload })),
    );
    return { sent: subs.length };
  }

  private assertEnabled() {
    if (!this.config.enabled)
      throw new ServiceUnavailableException(NOT_CONFIGURED);
  }
}

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
  );
}
