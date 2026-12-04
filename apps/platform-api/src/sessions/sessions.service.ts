import { Inject, Injectable } from '@nestjs/common';
import { Prisma, SessionStage } from '@prisma/client';
import { hmacToken, newSessionToken } from '../auth/lib/session-token';
import {
  AuthContext,
  FULL_SESSION_MS,
  PARTIAL_SESSION_MS,
} from '../common/auth-context';
import { RequestMeta } from '../common/http/request-meta';
import { Env } from '../config/env';
import { ENV } from '../config/env.module';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Crea una sesión y devuelve el token en claro (solo para la cookie). */
  async create(
    userId: string,
    stage: SessionStage,
    meta: RequestMeta,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const token = newSessionToken();
    const expiresAt = new Date(
      Date.now() + (stage === 'FULL' ? FULL_SESSION_MS : PARTIAL_SESSION_MS),
    );
    await db.teamSession.create({
      data: {
        userId,
        stage,
        expiresAt,
        tokenHmac: hmacToken(this.env.sessionSecret, token),
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return { token, expiresAt };
  }

  async authenticate(token: string): Promise<AuthContext | null> {
    const session = await this.prisma.teamSession.findUnique({
      where: { tokenHmac: hmacToken(this.env.sessionSecret, token) },
      include: { user: true },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      !session.user.active
    ) {
      return null;
    }
    const { user } = session;
    return {
      session: {
        id: session.id,
        stage: session.stage,
        expiresAt: session.expiresAt,
        reauthAt: session.reauthAt,
      },
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        hasTotp: !!user.totpSecretEnc,
      },
    };
  }

  async revoke(sessionId: string) {
    await this.prisma.teamSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Revoca todas las sesiones activas del usuario (menos `exceptId`). Devuelve cuántas. */
  async revokeAllForUser(
    userId: string,
    exceptId?: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const result = await db.teamSession.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }

  async markReauth(sessionId: string) {
    await this.prisma.teamSession.update({
      where: { id: sessionId },
      data: { reauthAt: new Date() },
    });
  }

  /** Cambia el token al pasar de parcial a completa (evita la fijación de sesión). */
  async promote(oldSessionId: string, userId: string, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      await tx.teamSession.update({
        where: { id: oldSessionId },
        data: { revokedAt: new Date() },
      });
      return this.create(userId, 'FULL', meta, tx);
    });
  }

  /** Alarga la sesión parcial mientras se hace el alta del segundo factor. */
  async touchPartial(sessionId: string) {
    await this.prisma.teamSession.updateMany({
      where: { id: sessionId, stage: 'PARTIAL', revokedAt: null },
      data: { expiresAt: new Date(Date.now() + PARTIAL_SESSION_MS) },
    });
  }

  /** Borra sesiones caducadas hace más de un día. */
  async purgeExpired() {
    await this.prisma.teamSession.deleteMany({
      where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60_000) } },
    });
  }
}
