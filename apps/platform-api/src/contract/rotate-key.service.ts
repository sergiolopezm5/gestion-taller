import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { RequestMeta } from '../common/http/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { InstanceAuth } from './contract.decorators';
import { UNAUTHORIZED_MESSAGE } from './guards/instance-auth.guard';
import { CONTRACT_VERSION } from './lib/desired-state';
import {
  generateInstanceKey,
  matchKey,
  PREVIOUS_KEY_TTL_MS,
} from './lib/instance-key';

export const ROTATION_NOT_ALLOWED = 'Operación no permitida.';

@Injectable()
export class RotateKeyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Solo con la clave ACTUAL y la marca `keyRotationPending`. La antigua pasa a `previous` durante
   * 24 h. Si la instancia pierde la respuesta, el OWNER revoca la clave y la instancia se
   * registra de nuevo (límite documentado).
   */
  async rotate(auth: InstanceAuth, meta: RequestMeta, now = new Date()) {
    const next = generateInstanceKey();
    return this.prisma.$transaction(async (tx) => {
      const [inst] = await tx.$queryRaw<
        {
          id: string;
          status: string;
          keyHash: string | null;
          previousKeyHash: string | null;
          previousKeyExpiresAt: Date | null;
          keyRotationPending: boolean;
        }[]
      >`SELECT "id", "status"::text AS "status", "keyHash", "previousKeyHash",
               "previousKeyExpiresAt", "keyRotationPending"
        FROM "Instance" WHERE "id" = ${auth.instanceId} FOR UPDATE`;
      if (
        !inst ||
        inst.status === 'DELETED' ||
        matchKey(inst, auth.presentedHash, now) !== 'current'
      ) {
        throw new UnauthorizedException(UNAUTHORIZED_MESSAGE);
      }
      if (!inst.keyRotationPending) {
        throw new ForbiddenException(ROTATION_NOT_ALLOWED);
      }
      await tx.instance.update({
        where: { id: inst.id },
        data: {
          keyHash: next.hash,
          previousKeyHash: inst.keyHash,
          previousKeyExpiresAt: new Date(now.getTime() + PREVIOUS_KEY_TTL_MS),
          keyRotationPending: false,
          keyRotationRequestedAt: null,
        },
      });
      await tx.instanceAlert.updateMany({
        where: {
          instanceId: inst.id,
          type: 'KEY_ROTATION_STALE',
          resolvedAt: null,
        },
        data: { resolvedAt: now },
      });
      await this.audit.record(
        {
          action: 'instance.key_rotated',
          entityType: 'Instance',
          entityId: inst.id,
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
      return { contractVersion: CONTRACT_VERSION, instanceKey: next.key };
    });
  }
}
