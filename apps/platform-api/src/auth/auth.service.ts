import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { TeamUser } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { AuthContext, REAUTH_WINDOW_MS } from '../common/auth-context';
import { RequestMeta } from '../common/http/request-meta';
import { Env } from '../config/env';
import { ENV } from '../config/env.module';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../sessions/sessions.service';
import {
  accountLocked,
  invalidTotp,
  passwordChangeRequired,
} from './auth-errors';
import {
  GhostLockouts,
  lockedUntilFor,
  retryAfterSeconds,
} from './lib/lockout';
import {
  findRecoveryHash,
  generateRecoveryCode,
  hashRecoveryCode,
  RECOVERY_CODE_COUNT,
} from './lib/recovery-codes';
import { decryptSecret, encryptSecret } from './lib/secret-box';
import { buildOtpauthUri, generateTotpSecret, verifyTotp } from './lib/totp';

export const BCRYPT_COST = 12;
const TOTP_ISSUER = 'Plataforma Gestion Taller';

@Injectable()
export class AuthService {
  private readonly ghosts = new GhostLockouts();
  /** Hash de una contraseña aleatoria: se compara siempre aunque el email no exista. */
  private readonly fakeHash = bcrypt.hashSync(
    randomBytes(16).toString('hex'),
    BCRYPT_COST,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ---------------------------------------------------------------- login

  async login(email: string, password: string, meta: RequestMeta) {
    const now = new Date();
    const user = await this.prisma.teamUser.findUnique({ where: { email } });
    // Siempre se hace una comparación bcrypt, exista o no el usuario.
    const passwordOk = await bcrypt.compare(
      password,
      user?.passwordHash ?? this.fakeHash,
    );

    const lockedUntil = user
      ? user.lockedUntil
      : this.ghosts.lockedUntil(email, now);
    if (lockedUntil && lockedUntil > now) {
      await this.audit.record({
        actorId: user?.id,
        action: 'auth.login_failed',
        after: { reason: 'locked', email },
        ...meta,
      });
      throw accountLocked(retryAfterSeconds(lockedUntil, now));
    }

    const temporaryExpired =
      !!user?.mustChangePassword &&
      !!user.temporaryPasswordExpiresAt &&
      user.temporaryPasswordExpiresAt <= now;

    if (!user || !user.active || !passwordOk || temporaryExpired) {
      const reason = !user
        ? 'unknown_email'
        : !user.active
          ? 'inactive'
          : temporaryExpired && passwordOk
            ? 'temporary_password_expired'
            : 'bad_password';
      const newLock = user
        ? await this.registerFailure(user.id, now)
        : this.ghostFailure(email, now);
      await this.audit.record({
        actorId: user?.id,
        action: 'auth.login_failed',
        after: { reason, email },
        ...meta,
      });
      if (newLock) throw accountLocked(retryAfterSeconds(newLock, now));
      throw new UnauthorizedException('Credenciales incorrectas.');
    }

    await this.sessions.purgeExpired();
    const session = await this.sessions.create(user.id, 'PARTIAL', meta);
    return {
      ...session,
      next: user.totpSecretEnc ? ('totp' as const) : ('setup' as const),
      mustChangePassword: user.mustChangePassword,
    };
  }

  // ---------------------------------------------------------------- 2FA login

  async verifySecondFactor(
    auth: AuthContext,
    dto: { code?: string; recoveryCode?: string },
    meta: RequestMeta,
  ) {
    if (!!dto.code === !!dto.recoveryCode) {
      throw new BadRequestException(
        'Indica el código TOTP o un código de recuperación.',
      );
    }
    if (auth.session.stage !== 'PARTIAL') {
      throw new ConflictException('Ya has iniciado sesión.');
    }
    const user = await this.loadUser(auth);
    if (!user.totpSecretEnc) {
      throw new ConflictException('Debes dar de alta el segundo factor.');
    }
    if (user.mustChangePassword) throw passwordChangeRequired();
    this.assertNotLocked(user);

    let method: 'totp' | 'recovery_code';
    let ok = false;
    if (dto.code) {
      method = 'totp';
      ok = await this.consumeTotp(user, dto.code);
    } else {
      method = 'recovery_code';
      ok = await this.consumeRecoveryCode(user, dto.recoveryCode);
    }

    if (!ok) {
      const lock = await this.registerFailure(user.id);
      await this.audit.record({
        actorId: user.id,
        action: 'auth.totp_failed',
        after: { method },
        ...meta,
      });
      if (lock) throw accountLocked(retryAfterSeconds(lock, new Date()));
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'TOTP_INVALID',
        message: 'El código no es correcto.',
      });
    }

    await this.clearFailures(user.id);
    if (method === 'recovery_code') {
      await this.audit.record({
        actorId: user.id,
        action: 'auth.recovery_code_used',
        ...meta,
      });
    }
    return this.completeLogin(auth, user.id, method, meta);
  }

  // ---------------------------------------------------------------- alta TOTP

  async setupTwoFactor(auth: AuthContext) {
    const user = await this.loadUser(auth);
    if (user.totpSecretEnc) {
      throw new ConflictException('El segundo factor ya está activo.');
    }
    if (user.mustChangePassword) throw passwordChangeRequired();

    const secret = generateTotpSecret();
    await this.prisma.teamUser.update({
      where: { id: user.id },
      data: {
        totpPendingSecretEnc: encryptSecret(
          this.env.totpEncryptionKey,
          secret,
          user.id,
        ),
      },
    });
    await this.sessions.touchPartial(auth.session.id);
    return {
      otpauthUri: buildOtpauthUri(secret, user.email, TOTP_ISSUER),
      secret,
    };
  }

  async enableTwoFactor(auth: AuthContext, code: string, meta: RequestMeta) {
    if (auth.session.stage !== 'PARTIAL') {
      throw new ConflictException('El segundo factor ya está activo.');
    }
    const user = await this.loadUser(auth);
    if (user.totpSecretEnc) {
      throw new ConflictException('El segundo factor ya está activo.');
    }
    if (user.mustChangePassword) throw passwordChangeRequired();
    if (!user.totpPendingSecretEnc) {
      throw new BadRequestException('Primero solicita el alta del 2FA.');
    }
    this.assertNotLocked(user);

    const secret = decryptSecret(
      this.env.totpEncryptionKey,
      user.totpPendingSecretEnc,
      user.id,
    );
    const step = verifyTotp(secret, code, Date.now(), user.lastTotpStep);
    if (step === null) {
      const lock = await this.registerFailure(user.id);
      await this.audit.record({
        actorId: user.id,
        action: 'auth.totp_failed',
        after: { method: 'enable' },
        ...meta,
      });
      if (lock) throw accountLocked(retryAfterSeconds(lock, new Date()));
      throw invalidTotp();
    }

    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
      generateRecoveryCode(),
    );
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.teamUser.updateMany({
        where: { id: user.id, totpSecretEnc: null },
        data: {
          totpSecretEnc: user.totpPendingSecretEnc,
          totpPendingSecretEnc: null,
          lastTotpStep: step,
          recoveryCodeHashes: recoveryCodes.map(hashRecoveryCode),
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException('El segundo factor ya está activo.');
      }
      await this.audit.record(
        { actorId: user.id, action: 'auth.totp_enabled', ...meta },
        tx,
      );
    });

    const login = await this.completeLogin(auth, user.id, 'totp_setup', meta);
    return { ...login, recoveryCodes };
  }

  // ---------------------------------------------------------------- contraseña

  async changePassword(
    auth: AuthContext,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ) {
    if (auth.session.stage === 'PARTIAL' && !auth.user.mustChangePassword) {
      throw new ForbiddenException('Completa primero el segundo factor.');
    }
    const user = await this.loadUser(auth);
    this.assertNotLocked(user);

    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      const lock = await this.registerFailure(user.id);
      await this.audit.record({
        actorId: user.id,
        action: 'auth.password_change_failed',
        ...meta,
      });
      if (lock) throw accountLocked(retryAfterSeconds(lock, new Date()));
      throw new ForbiddenException({
        statusCode: 403,
        code: 'CURRENT_PASSWORD_INVALID',
        message: 'La contraseña actual no es correcta.',
      });
    }
    if (newPassword === currentPassword) {
      throw new BadRequestException(
        'La nueva contraseña debe ser distinta de la actual.',
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
    await this.prisma.$transaction(async (tx) => {
      await tx.teamUser.update({
        where: { id: user.id },
        data: {
          passwordHash,
          mustChangePassword: false,
          temporaryPasswordExpiresAt: null,
        },
      });
      await this.sessions.revokeAllForUser(user.id, auth.session.id, tx);
      await this.audit.record(
        { actorId: user.id, action: 'auth.password_changed', ...meta },
        tx,
      );
    });
    if (auth.session.stage === 'PARTIAL') {
      await this.sessions.touchPartial(auth.session.id);
    }
    return { ok: true };
  }

  // ---------------------------------------------------------------- reauth

  async reauth(auth: AuthContext, code: string, meta: RequestMeta) {
    const user = await this.loadUser(auth);
    this.assertNotLocked(user);
    if (!(await this.consumeTotp(user, code))) {
      const lock = await this.registerFailure(user.id);
      await this.audit.record({
        actorId: user.id,
        action: 'auth.reauth_failed',
        ...meta,
      });
      if (lock) throw accountLocked(retryAfterSeconds(lock, new Date()));
      throw invalidTotp();
    }
    await this.clearFailures(user.id);
    await this.sessions.markReauth(auth.session.id);
    await this.audit.record({
      actorId: user.id,
      action: 'auth.reauth_ok',
      ...meta,
    });
    return { reauthValidUntil: new Date(Date.now() + REAUTH_WINDOW_MS) };
  }

  // ---------------------------------------------------------------- sesión

  me(auth: AuthContext) {
    const { reauthAt } = auth.session;
    const until = reauthAt
      ? new Date(reauthAt.getTime() + REAUTH_WINDOW_MS)
      : null;
    return {
      id: auth.user.id,
      email: auth.user.email,
      name: auth.user.name,
      role: auth.user.role,
      reauthValidUntil: until && until > new Date() ? until : null,
    };
  }

  async logout(auth: AuthContext, meta: RequestMeta) {
    await this.sessions.revoke(auth.session.id);
    await this.audit.record({
      actorId: auth.user.id,
      action: 'auth.logout',
      ...meta,
    });
  }

  async logoutAll(auth: AuthContext, meta: RequestMeta) {
    const count = await this.sessions.revokeAllForUser(auth.user.id);
    await this.audit.record({
      actorId: auth.user.id,
      action: 'auth.logout_all',
      entityType: 'TeamUser',
      entityId: auth.user.id,
      after: { revoked: count },
      ...meta,
    });
  }

  // ---------------------------------------------------------------- internos

  private async completeLogin(
    auth: AuthContext,
    userId: string,
    method: string,
    meta: RequestMeta,
  ) {
    const session = await this.sessions.promote(auth.session.id, userId, meta);
    await this.prisma.teamUser.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });
    await this.audit.record({
      actorId: userId,
      action: 'auth.login_ok',
      after: { method },
      ...meta,
    });
    return session;
  }

  private async loadUser(auth: AuthContext): Promise<TeamUser> {
    return this.prisma.teamUser.findUniqueOrThrow({
      where: { id: auth.user.id },
    });
  }

  private assertNotLocked(user: TeamUser) {
    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw accountLocked(retryAfterSeconds(user.lockedUntil, now));
    }
  }

  /** Acepta el código solo si su paso es posterior al último usado (atómico). */
  private async consumeTotp(user: TeamUser, code: string): Promise<boolean> {
    if (!user.totpSecretEnc) return false;
    const secret = decryptSecret(
      this.env.totpEncryptionKey,
      user.totpSecretEnc,
      user.id,
    );
    const step = verifyTotp(secret, code, Date.now(), user.lastTotpStep);
    if (step === null) return false;
    const result = await this.prisma.teamUser.updateMany({
      where: {
        id: user.id,
        OR: [{ lastTotpStep: null }, { lastTotpStep: { lt: step } }],
      },
      data: { lastTotpStep: step },
    });
    return result.count === 1;
  }

  private async consumeRecoveryCode(user: TeamUser, code: string) {
    const hash = findRecoveryHash(code, user.recoveryCodeHashes);
    if (!hash) return false;
    // Atómico: si dos peticiones usan el mismo código, solo una lo consume.
    const removed = await this.prisma.$executeRaw`
      UPDATE "TeamUser"
      SET "recoveryCodeHashes" = array_remove("recoveryCodeHashes", ${hash})
      WHERE "id" = ${user.id} AND ${hash} = ANY("recoveryCodeHashes")`;
    return removed === 1;
  }

  /** Suma un fallo y devuelve el bloqueo resultante (o null). */
  private async registerFailure(userId: string, now = new Date()) {
    return this.prisma.$transaction(async (tx) => {
      const { failedAttempts } = await tx.teamUser.update({
        where: { id: userId },
        data: { failedAttempts: { increment: 1 } },
        select: { failedAttempts: true },
      });
      const lockedUntil = lockedUntilFor(failedAttempts, now);
      if (lockedUntil) {
        await tx.teamUser.update({
          where: { id: userId },
          data: { lockedUntil },
        });
      }
      return lockedUntil;
    });
  }

  private ghostFailure(email: string, now: Date) {
    this.ghosts.registerFailure(email, now);
    return this.ghosts.lockedUntil(email, now);
  }

  private async clearFailures(userId: string) {
    await this.prisma.teamUser.update({
      where: { id: userId },
      data: { failedAttempts: 0, lockedUntil: null },
    });
  }
}
