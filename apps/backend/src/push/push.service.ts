import { Injectable, Logger } from '@nestjs/common';
import { PushKind } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildPushText,
  kindsForUser,
  PushSendKind,
  PushTarget,
  PUSH_SEND_OPTIONS,
} from './lib/push-kinds';
import { PushConfig } from './push-config';
import { pushContext, PushRequestContext } from './push-context';
import { PushJob, PushSenderService } from './push-sender.service';
import { PushEvent } from './push.types';

const MAX_PAYLOAD_BYTES = 1024;
const DEFAULT_ICON = '/icons/default-192.png';

interface Group {
  userId: string;
  kind: PushKind;
  count: number;
  targets: Array<PushTarget | undefined>;
}

/**
 * Avisos push (D-260). Los servicios llaman a `enqueue()` dentro de su flujo; el envío ocurre
 * después, cuando el controlador termina sin error (`PushFlushInterceptor` → `flush()`), y sin
 * que la respuesta HTTP espere. Sin VAPID no hace nada ni encola.
 *
 * Reglas: nunca se avisa a quien hace la acción (el actor se quita en `flush`), un aviso por
 * destinatario y `kind`, rol ACTUAL del destinatario y preferencias (sin fila = activado).
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: PushConfig,
    private readonly sender: PushSenderService,
  ) {}

  get enabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Anota un aviso. Con contexto de petición, lo guarda hasta el `flush()`; sin él (cron), va
   * directo a la cola y sin actor que excluir.
   */
  enqueue(event: PushEvent): void {
    if (!this.config.enabled) return;
    const clean = this.clean(event);
    if (!clean) return;

    const ctx = pushContext.getStore();
    if (!ctx) {
      this.later(() => this.dispatch([clean], clean.tenantId, undefined));
      return;
    }
    if (ctx.failed) return; // la petición falló: nada de lo suyo se avisa
    if (ctx.closed) {
      // Evento tardío (trabajo que sigue tras la respuesta): mismas reglas que el flush.
      this.later(() => this.dispatch([clean], ctx.tenantId, ctx.actorUserId));
      return;
    }
    ctx.events.push(clean);
  }

  /**
   * Para el trabajo sin petición (cron): un lote de eventos del mismo tenant se despacha junto,
   * así que `dispatch` agrupa un aviso por (destinatario, kind) en vez de uno por evento.
   * Con contexto de petición equivale a llamar a `enqueue` por cada evento.
   */
  enqueueBatch(tenantId: string, events: PushEvent[]): void {
    if (!this.config.enabled) return;
    if (pushContext.getStore()) {
      for (const event of events) this.enqueue(event);
      return;
    }
    const clean = events
      .filter((e) => e.tenantId === tenantId)
      .map((e) => this.clean(e))
      .filter((e): e is PushEvent => e !== null);
    if (clean.length === 0) return;
    this.later(() => this.dispatch(clean, tenantId, undefined));
  }

  /** Normaliza destinatarios (únicos, no vacíos); `null` si no queda ninguno. */
  private clean(event: PushEvent): PushEvent | null {
    const recipientUserIds = [
      ...new Set(
        (event.recipientUserIds ?? []).filter(
          (id) => typeof id === 'string' && id.length > 0,
        ),
      ),
    ];
    return recipientUserIds.length === 0
      ? null
      : { ...event, recipientUserIds };
  }

  /** Posición del buffer de la petición, para `discardSince` (0 sin contexto o sin VAPID). */
  mark(): number {
    return pushContext.getStore()?.events.length ?? 0;
  }

  /**
   * Descarta lo encolado desde `mark` en la petición actual. Para quien captura el error de
   * una transacción y sigue (p. ej. `applyOne` del asistente): lo deshecho no se avisa.
   */
  discardSince(mark: number): void {
    const ctx = pushContext.getStore();
    if (ctx && mark >= 0 && mark < ctx.events.length) ctx.events.length = mark;
  }

  /** Lo llama el interceptor cuando el controlador resolvió sin error. */
  flush(ctx: PushRequestContext): void {
    const events = ctx.events.splice(0);
    ctx.closed = true;
    if (events.length === 0) return;
    this.later(() => this.dispatch(events, ctx.tenantId, ctx.actorUserId));
  }

  /** Lo llama el interceptor cuando el controlador lanzó: nada de lo encolado se envía. */
  discard(ctx: PushRequestContext): void {
    ctx.events.length = 0;
    ctx.closed = true;
    ctx.failed = true;
  }

  /** Fuera del camino de la respuesta HTTP y sin que ningún error llegue a la petición. */
  private later(task: () => Promise<void>): void {
    setImmediate(() => {
      task().catch(() => {
        this.logger.warn('No se pudieron preparar los avisos push');
      });
    });
  }

  /**
   * Resuelve destinatarios, rol, preferencias y suscripciones, y pasa los envíos a la cola.
   * `tenantId` es el de la petición (JWT): los eventos de otro tenant se descartan.
   */
  async dispatch(
    events: PushEvent[],
    tenantId: string | undefined,
    actorUserId: string | undefined,
  ): Promise<void> {
    const valid = events.filter((e) => e.tenantId === tenantId);
    if (valid.length !== events.length)
      this.logger.warn(
        `Avisos push descartados por no ser del taller de la petición: ${events.length - valid.length}`,
      );
    if (valid.length === 0 || !tenantId) return;

    // Agrupa por (destinatario, kind) sin el actor.
    const groups = new Map<string, Group>();
    for (const event of valid) {
      for (const userId of event.recipientUserIds) {
        if (userId === actorUserId) continue;
        const key = `${userId}|${event.kind}`;
        const group = groups.get(key) ?? {
          userId,
          kind: event.kind,
          count: 0,
          targets: [],
        };
        group.count += Math.max(1, Math.floor(event.count ?? 1));
        group.targets.push(event.target);
        groups.set(key, group);
      }
    }
    if (groups.size === 0) return;

    const userIds = [...new Set([...groups.values()].map((g) => g.userId))];
    const users = await this.prisma.user.findMany({
      where: { tenantId, id: { in: userIds } },
      select: { id: true, role: true, isSchedulable: true },
    });
    const kindsByUser = new Map(users.map((u) => [u.id, kindsForUser(u)]));

    const disabled = await this.prisma.userPushPreference.findMany({
      where: { tenantId, userId: { in: userIds }, enabled: false },
      select: { userId: true, kind: true },
    });
    const off = new Set(disabled.map((p) => `${p.userId}|${p.kind}`));

    const deliver = [...groups.entries()]
      .filter(
        ([key, g]) =>
          (kindsByUser.get(g.userId) ?? []).includes(g.kind) && !off.has(key),
      )
      .map(([, g]) => g);
    if (deliver.length === 0) return;

    const subs = await this.prisma.pushSubscription.findMany({
      where: {
        tenantId,
        userId: { in: [...new Set(deliver.map((g) => g.userId))] },
      },
      select: {
        id: true,
        tenantId: true,
        userId: true,
        endpoint: true,
        p256dh: true,
        auth: true,
      },
    });
    if (subs.length === 0) return;

    const icon = await this.iconFor(tenantId);
    const jobs: PushJob[] = [];
    for (const group of deliver) {
      const payload = this.payload(
        group.kind,
        group.count,
        group.targets,
        icon,
      );
      for (const sub of subs.filter((s) => s.userId === group.userId))
        jobs.push({
          subscription: {
            id: sub.id,
            tenantId: sub.tenantId,
            endpoint: sub.endpoint,
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
          kind: group.kind,
          payload,
        });
    }
    this.sender.enqueue(jobs);
  }

  /** Payload JSON (§6.5): `v`, `kind`, textos fijos, `url` del servidor, `tag` e `icon`. */
  payload(
    kind: PushSendKind,
    count: number,
    targets: Array<PushTarget | undefined>,
    icon: string,
  ): string {
    const text = buildPushText(kind, count, targets);
    const base = {
      v: 1,
      kind,
      title: text.title,
      body: text.body,
      url: text.url,
      tag: PUSH_SEND_OPTIONS[kind].tag.slice(0, 64),
    };
    const full = JSON.stringify({ ...base, icon });
    return Buffer.byteLength(full) <= MAX_PAYLOAD_BYTES
      ? full
      : JSON.stringify(base);
  }

  /** Icono del manifiesto del taller si tiene logo; si no, el genérico (T-0036). */
  async iconFor(tenantId: string): Promise<string> {
    try {
      const branding = await this.prisma.tenantBranding.findFirst({
        where: { tenantId, logoVersion: { gt: 0 }, icon192Png: { not: null } },
        select: { appKey: true, logoVersion: true },
      });
      return branding
        ? `/api/public/pwa/${branding.appKey}/icons/icon-192.png?v=${branding.logoVersion}`
        : DEFAULT_ICON;
    } catch {
      return DEFAULT_ICON;
    }
  }
}
