import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TeamRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { BCRYPT_COST } from '../auth/auth.service';
import { AuthContext } from '../common/auth-context';
import { RequestMeta } from '../common/http/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../sessions/sessions.service';
import { temporaryPasswordExpiry } from './lib/temporary-password';

const VIEW = {
  id: true,
  email: true,
  name: true,
  role: true,
  active: true,
  mustChangePassword: true,
  lockedUntil: true,
  lastLoginAt: true,
  createdAt: true,
  totpSecretEnc: true,
} satisfies Prisma.TeamUserSelect;

type Row = Prisma.TeamUserGetPayload<{ select: typeof VIEW }>;

/** Nunca incluye hashes ni secretos: solo si el 2FA está activo. */
function toView({ totpSecretEnc, ...row }: Row) {
  return { ...row, totpEnabled: !!totpSecretEnc };
}

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const rows = await this.prisma.teamUser.findMany({
      select: VIEW,
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
    });
    return rows.map(toView);
  }

  async create(
    actor: AuthContext,
    dto: { email: string; name: string; role: TeamRole },
    meta: RequestMeta,
  ) {
    if (
      await this.prisma.teamUser.findUnique({ where: { email: dto.email } })
    ) {
      throw new ConflictException('Ya existe un usuario con ese email.');
    }
    const temporaryPassword = randomBytes(18).toString('base64url');
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_COST);
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.teamUser.create({
        data: {
          email: dto.email,
          name: dto.name,
          role: dto.role,
          passwordHash,
          mustChangePassword: true,
          temporaryPasswordExpiresAt: temporaryPasswordExpiry(),
        },
        select: VIEW,
      });
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'team.created',
          entityType: 'TeamUser',
          entityId: created.id,
          after: {
            email: created.email,
            name: created.name,
            role: created.role,
          },
          ...meta,
        },
        tx,
      );
      return created;
    });
    return { user: toView(user), temporaryPassword };
  }

  changeRole(
    actor: AuthContext,
    id: string,
    role: TeamRole,
    meta: RequestMeta,
  ) {
    return this.mutate(
      actor,
      id,
      'team.role_changed',
      meta,
      async (tx, target) => {
        if (target.role === role) {
          throw new BadRequestException('El usuario ya tiene ese rol.');
        }
        if (target.role === 'OWNER' && target.active) {
          await this.assertAnotherOwner(tx, id);
        }
        await tx.teamUser.update({ where: { id }, data: { role } });
        return { before: { role: target.role }, after: { role } };
      },
    );
  }

  deactivate(actor: AuthContext, id: string, meta: RequestMeta) {
    return this.mutate(
      actor,
      id,
      'team.deactivated',
      meta,
      async (tx, target) => {
        if (!target.active) {
          throw new BadRequestException('El usuario ya está desactivado.');
        }
        if (target.role === 'OWNER') await this.assertAnotherOwner(tx, id);
        await tx.teamUser.update({ where: { id }, data: { active: false } });
        const revoked = await this.sessions.revokeAllForUser(id, undefined, tx);
        return {
          before: { active: true },
          after: { active: false, revokedSessions: revoked },
        };
      },
    );
  }

  reactivate(actor: AuthContext, id: string, meta: RequestMeta) {
    return this.mutate(
      actor,
      id,
      'team.reactivated',
      meta,
      async (tx, target) => {
        // También desbloquea una cuenta activa bloqueada por intentos fallidos.
        await tx.teamUser.update({
          where: { id },
          data: { active: true, failedAttempts: 0, lockedUntil: null },
        });
        return {
          before: { active: target.active, locked: !!target.lockedUntil },
          after: { active: true, locked: false },
        };
      },
    );
  }

  /**
   * Restablece el 2FA y la contraseña: un OWNER (o quien tenga la contraseña) no
   * puede dar de alta un TOTP propio con la contraseña vieja. Devuelve la nueva
   * contraseña temporal una sola vez.
   */
  async resetTwoFactor(actor: AuthContext, id: string, meta: RequestMeta) {
    const temporaryPassword = randomBytes(18).toString('base64url');
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_COST);
    const user = await this.mutate(
      actor,
      id,
      'team.2fa_reset',
      meta,
      async (tx) => {
        await tx.teamUser.update({
          where: { id },
          data: {
            totpSecretEnc: null,
            totpPendingSecretEnc: null,
            lastTotpStep: null,
            recoveryCodeHashes: [],
            failedAttempts: 0,
            lockedUntil: null,
            passwordHash,
            mustChangePassword: true,
            temporaryPasswordExpiresAt: temporaryPasswordExpiry(),
          },
        });
        const revoked = await this.sessions.revokeAllForUser(id, undefined, tx);
        return {
          before: { totpEnabled: true },
          after: {
            totpEnabled: false,
            mustChangePassword: true,
            revokedSessions: revoked,
          },
        };
      },
    );
    return { user, temporaryPassword };
  }

  revokeSessions(actor: AuthContext, id: string, meta: RequestMeta) {
    return this.mutate(actor, id, 'team.sessions_revoked', meta, async (tx) => {
      const revoked = await this.sessions.revokeAllForUser(id, undefined, tx);
      return { after: { revokedSessions: revoked } };
    });
  }

  /**
   * Ejecuta un cambio sobre un usuario del equipo en una transacción, con los
   * OWNER activos bloqueados (así dos cambios a la vez no dejan el equipo sin OWNER)
   * y su evento de auditoría.
   */
  private async mutate(
    actor: AuthContext,
    id: string,
    action: string,
    meta: RequestMeta,
    change: (
      tx: Prisma.TransactionClient,
      target: Row,
    ) => Promise<{ before?: unknown; after?: unknown }>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TeamUser" WHERE "role" = 'OWNER' AND "active" = true FOR UPDATE`;
      const target = await tx.teamUser.findUnique({
        where: { id },
        select: VIEW,
      });
      if (!target) throw new NotFoundException('Usuario no encontrado.');
      const diff = await change(tx, target);
      await this.audit.record(
        {
          actorId: actor.user.id,
          action,
          entityType: 'TeamUser',
          entityId: id,
          ...diff,
          ...meta,
        },
        tx,
      );
      return toView(
        await tx.teamUser.findUniqueOrThrow({ where: { id }, select: VIEW }),
      );
    });
  }

  private async assertAnotherOwner(tx: Prisma.TransactionClient, id: string) {
    const others = await tx.teamUser.count({
      where: { role: 'OWNER', active: true, id: { not: id } },
    });
    if (others === 0) {
      throw new ConflictException(
        'Debe quedar al menos un OWNER activo en el equipo.',
      );
    }
  }
}
