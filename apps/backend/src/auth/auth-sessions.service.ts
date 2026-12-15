import {
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthSession, Role } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SESSION_CONFIG, SessionConfig } from './session-config';

/**
 * Margen para reutilizar una vez el refresh anterior si su sucesor no se ha usado nunca: respuesta
 * perdida (iOS suspende la PWA con la renovación en vuelo), F5 o dos pestañas. 24 h (D-435).
 */
export const REFRESH_GRACE_MS = 24 * 60 * 60 * 1000;
/** Usos de la gracia más tardíos que esto se registran como `warn` (SEC-56). */
const GRACE_WARN_AFTER_SECONDS = 60;
export const USER_AGENT_MAX_LENGTH = 512;
const REFRESH_TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

export type IssueOptions = {
  rememberMe?: boolean;
  isApp?: boolean;
  userAgent?: string;
};

export type RequestContext = {
  userAgent?: string;
  ip?: string;
  /** El cliente se declara app instalada: sube la familia a `isApp`, nunca la baja (D-436). */
  isApp?: boolean;
};

type SessionFlags = { rememberMe: boolean; isApp: boolean };

export type IssuedRefresh = {
  /** Valor opaco para la cookie. Solo existe aquí: en la BD va su hash. */
  refreshToken: string;
  expiresAt: Date;
  /** `Max-Age` de la cookie: siempre persistente (D-427). */
  maxAgeSeconds: number;
};

export type RotatedSession = IssuedRefresh & {
  user: { id: string; tenantId: string; role: Role; tokenVersion: number };
};

type Tx = Pick<PrismaService, 'authSession'>;

/** Se lanza dentro de una transacción para deshacerla y pasar a tratarlo como reutilización. */
class ReuseDetected extends Error {}

export const hashRefreshToken = (raw: string) =>
  createHash('sha256').update(raw).digest('hex');

/**
 * Sesiones de refresco (T-0064, D-359): cada refresh es opaco, de un solo uso y rota dentro de su
 * familia. La búsqueda por `tokenHash` (256 bits de entropía) no lleva `tenantId` porque el refresh
 * llega antes de conocer el taller; el taller, el rol y la versión se leen siempre del `User`.
 */
@Injectable()
export class AuthSessionsService {
  private readonly logger = new Logger(AuthSessionsService.name);

  /** Reloj; los tests lo sustituyen. */
  now: () => Date = () => new Date();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SESSION_CONFIG) private readonly config: SessionConfig,
  ) {}

  /** Abre una sesión nueva (login): familia nueva y tope absoluto desde ahora. */
  async issue(
    user: { id: string; tenantId: string; tokenVersion: number },
    options: IssueOptions = {},
  ): Promise<IssuedRefresh> {
    const now = this.now();
    const rememberMe = options.rememberMe === true;
    const isApp = options.isApp === true;
    const absoluteExpiresAt = new Date(
      now.getTime() + this.config.absoluteTtlMs,
    );
    const { raw, hash } = this.newToken();
    const expiresAt = this.slideExpiry(
      now,
      { rememberMe, isApp },
      absoluteExpiresAt,
    );
    await this.prisma.authSession.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        tokenHash: hash,
        familyId: randomUUID(),
        rememberMe,
        isApp,
        userAgent: this.truncateUserAgent(options.userAgent),
        tokenVersion: user.tokenVersion,
        createdAt: now,
        lastUsedAt: now,
        expiresAt,
        absoluteExpiresAt,
      },
    });
    return this.result(raw, expiresAt, now);
  }

  /**
   * Cambia un refresh por otro. Cualquier fallo es un 401 idéntico; los casos de robo o de usuario
   * que ya no vale revocan toda la familia. Orden: inexistente, revocado, rotado (gracia o
   * reutilización), caducado, usuario/taller/versión, y rotación atómica.
   */
  async rotate(raw: string, ctx: RequestContext = {}): Promise<RotatedSession> {
    const session = REFRESH_TOKEN_FORMAT.test(raw)
      ? await this.prisma.authSession.findUnique({
          where: { tokenHash: hashRefreshToken(raw) },
        })
      : null;
    if (!session) throw new UnauthorizedException();
    return this.rotateSession(session, ctx);
  }

  /** Logout: revoca la familia del refresh. Idempotente y sin error si no existe. */
  async revokeFamily(raw: string): Promise<void> {
    if (!REFRESH_TOKEN_FORMAT.test(raw)) return;
    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash: hashRefreshToken(raw) },
    });
    if (session) await this.revokeFamilyOf(session);
  }

  /** Cierra todas las sesiones de un usuario de ese taller. Devuelve cuántas revocó. */
  async revokeAllForUser(tenantId: string, userId: string): Promise<number> {
    const { count } = await this.prisma.authSession.updateMany({
      where: { tenantId, userId, revokedAt: null },
      data: { revokedAt: this.now() },
    });
    return count;
  }

  /** Mantenimiento: borra las sesiones caducadas o revocadas hace más de `retentionDays`. */
  async deleteStale(retentionDays = 7): Promise<number> {
    const cut = new Date(
      this.now().getTime() - retentionDays * 24 * 60 * 60 * 1000,
    );
    // Tarea sin tenant (como el resto de limpiezas): borra por antigüedad sin leer contenido.
    const { count } = await this.prisma.authSession.deleteMany({
      where: { OR: [{ expiresAt: { lt: cut } }, { revokedAt: { lt: cut } }] },
    });
    return count;
  }

  private async rotateSession(
    session: AuthSession,
    ctx: RequestContext,
  ): Promise<RotatedSession> {
    const now = this.now();
    if (session.revokedAt) return this.reuse(session, ctx, 'revocado');

    const viaGrace = !!session.rotatedAt;
    if (viaGrace && !this.graceAllowed(session, ctx, now)) {
      return this.reuse(session, ctx, 'reutilizado');
    }
    if (
      now >= session.expiresAt ||
      now >= session.absoluteExpiresAt // caducada: 401 sin revocar nada
    ) {
      throw new UnauthorizedException();
    }

    const user = await this.prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, tenantId: true, role: true, tokenVersion: true },
    });
    if (
      !user ||
      user.tenantId !== session.tenantId ||
      user.tokenVersion !== session.tokenVersion
    ) {
      await this.revokeFamilyOf(session);
      this.logger.warn(
        `Refresh con usuario no válido: ${this.describe(session, ctx)}`,
      );
      throw new UnauthorizedException();
    }

    try {
      const issued = viaGrace
        ? await this.rotateViaGrace(session, ctx, now)
        : await this.rotateOnce(session, ctx, now);
      return { ...issued, user };
    } catch (error) {
      if (error instanceof ReuseDetected) {
        return this.reuse(session, ctx, 'reutilizado');
      }
      throw error;
    }
  }

  /** Rotación normal. Si otra petición se adelantó, se vuelve a leer la fila y decide la gracia. */
  private async rotateOnce(
    session: AuthSession,
    ctx: RequestContext,
    now: Date,
  ): Promise<IssuedRefresh> {
    const successorId = randomUUID();
    const next = this.newToken();
    const flags = this.effectiveFlags(session, ctx);
    const expiresAt = this.slideExpiry(now, flags, session.absoluteExpiresAt);
    const claimed = await this.prisma.$transaction(async (tx: Tx) => {
      const { count } = await tx.authSession.updateMany({
        where: { id: session.id, rotatedAt: null, revokedAt: null },
        data: { rotatedAt: now, lastUsedAt: now, replacedById: successorId },
      });
      if (count === 0) return false;
      await tx.authSession.create({
        data: this.successorData(
          session,
          ctx,
          now,
          successorId,
          next.hash,
          expiresAt,
          flags,
        ),
      });
      return true;
    });
    if (claimed) {
      this.logUpgrade(session, flags, ctx);
      return this.result(next.raw, expiresAt, now);
    }

    const fresh = await this.prisma.authSession.findUnique({
      where: { id: session.id },
    });
    if (!fresh || fresh.revokedAt || !fresh.rotatedAt)
      throw new ReuseDetected();
    if (!this.graceAllowed(fresh, ctx, now)) throw new ReuseDetected();
    return this.rotateViaGrace(fresh, ctx, now);
  }

  /**
   * Gracia: el refresh padre T0 ya se rotó hace menos de REFRESH_GRACE_MS. Se acepta una sola vez,
   * con el mismo user-agent y si su sucesor S sigue sin usar: se revoca S y se emite S' en su lugar.
   */
  private async rotateViaGrace(
    session: AuthSession,
    ctx: RequestContext,
    now: Date,
  ): Promise<IssuedRefresh> {
    if (!session.replacedById) throw new ReuseDetected();
    const successorId = randomUUID();
    const replacedById = session.replacedById;
    const next = this.newToken();
    const flags = this.effectiveFlags(session, ctx);
    const expiresAt = this.slideExpiry(now, flags, session.absoluteExpiresAt);
    await this.prisma.$transaction(async (tx: Tx) => {
      const grace = await tx.authSession.updateMany({
        where: { id: session.id, graceUsedAt: null, revokedAt: null },
        data: { graceUsedAt: now, replacedById: successorId },
      });
      if (grace.count === 0) throw new ReuseDetected();
      const revoked = await tx.authSession.updateMany({
        where: { id: replacedById, rotatedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      if (revoked.count === 0) throw new ReuseDetected();
      await tx.authSession.create({
        data: this.successorData(
          session,
          ctx,
          now,
          successorId,
          next.hash,
          expiresAt,
          flags,
        ),
      });
    });
    const elapsedSeconds = session.rotatedAt
      ? Math.round((now.getTime() - session.rotatedAt.getTime()) / 1000)
      : 0;
    // Pasado el minuto ya no es un F5 ni dos pestañas: `warn` para poder alertar (SEC-56).
    const message = `Refresh por gracia tras ${elapsedSeconds} s: sucesor reemitido (${this.describe(session, ctx)})`;
    if (elapsedSeconds > GRACE_WARN_AFTER_SECONDS) this.logger.warn(message);
    else this.logger.log(message);
    this.logUpgrade(session, flags, ctx);
    return this.result(next.raw, expiresAt, now);
  }

  /** `isApp` solo sube: lo que la familia ya tenía, o lo que declara ahora el cliente. */
  private effectiveFlags(
    session: AuthSession,
    ctx: RequestContext,
  ): SessionFlags {
    return {
      rememberMe: session.rememberMe,
      isApp: session.isApp || ctx.isApp === true,
    };
  }

  private logUpgrade(
    session: AuthSession,
    flags: SessionFlags,
    ctx: RequestContext,
  ) {
    if (flags.isApp && !session.isApp) {
      this.logger.log(
        `Sesión marcada como app en el refresh (${this.describe(session, ctx)})`,
      );
    }
  }

  private graceAllowed(
    session: AuthSession,
    ctx: RequestContext,
    now: Date,
  ): boolean {
    return (
      !!session.rotatedAt &&
      !session.graceUsedAt &&
      !session.revokedAt &&
      !!session.replacedById &&
      now.getTime() - session.rotatedAt.getTime() <= REFRESH_GRACE_MS &&
      (session.userAgent ?? '') ===
        (this.truncateUserAgent(ctx.userAgent) ?? '')
    );
  }

  private async reuse(
    session: AuthSession,
    ctx: RequestContext,
    reason: string,
  ): Promise<never> {
    await this.revokeFamilyOf(session);
    this.logger.warn(
      `Refresh ${reason}: familia revocada (${this.describe(session, ctx)})`,
    );
    throw new UnauthorizedException();
  }

  private revokeFamilyOf(session: AuthSession) {
    return this.prisma.authSession.updateMany({
      where: {
        tenantId: session.tenantId,
        familyId: session.familyId,
        revokedAt: null,
      },
      data: { revokedAt: this.now() },
    });
  }

  private describe(session: AuthSession, ctx: RequestContext): string {
    return `sessionId=${session.id} familyId=${session.familyId} tenantId=${session.tenantId} userId=${session.userId} ip=${ctx.ip ?? '?'}`;
  }

  private successorData(
    parent: AuthSession,
    ctx: RequestContext,
    now: Date,
    id: string,
    tokenHash: string,
    expiresAt: Date,
    flags: SessionFlags,
  ) {
    return {
      id,
      tenantId: parent.tenantId,
      userId: parent.userId,
      tokenHash,
      familyId: parent.familyId,
      rememberMe: flags.rememberMe,
      isApp: flags.isApp,
      userAgent: this.truncateUserAgent(ctx.userAgent),
      tokenVersion: parent.tokenVersion,
      createdAt: now,
      lastUsedAt: now,
      expiresAt,
      absoluteExpiresAt: parent.absoluteExpiresAt,
    };
  }

  private ttlMs(flags: SessionFlags): number {
    if (flags.isApp) return this.config.appTtlMs;
    if (flags.rememberMe) return this.config.rememberTtlMs;
    return this.config.idleTtlMs;
  }

  private slideExpiry(
    now: Date,
    flags: SessionFlags,
    absoluteExpiresAt: Date,
  ): Date {
    return new Date(
      Math.min(now.getTime() + this.ttlMs(flags), absoluteExpiresAt.getTime()),
    );
  }

  private result(raw: string, expiresAt: Date, now: Date): IssuedRefresh {
    return {
      refreshToken: raw,
      expiresAt,
      maxAgeSeconds: Math.max(
        0,
        Math.ceil((expiresAt.getTime() - now.getTime()) / 1000),
      ),
    };
  }

  private newToken() {
    const raw = randomBytes(32).toString('base64url');
    return { raw, hash: hashRefreshToken(raw) };
  }

  private truncateUserAgent(userAgent?: string): string | undefined {
    return userAgent?.slice(0, USER_AGENT_MAX_LENGTH) || undefined;
  }
}
