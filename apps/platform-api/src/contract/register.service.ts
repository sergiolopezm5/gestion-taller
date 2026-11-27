import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { RequestMeta } from '../common/http/request-meta';
import { hashRegistrationToken } from '../lifecycle/secrets';
import { systemStatesFrom } from '../lifecycle/transitions';
import { PrismaService } from '../prisma/prisma.service';
import { UNAUTHORIZED_MESSAGE } from './guards/instance-auth.guard';
import { RegisterDto } from './dto/register.dto';
import { CONTRACT_VERSION } from './lib/desired-state';
import { generateInstanceKey } from './lib/instance-key';

interface Consumed {
  id: string;
  type: 'SAAS' | 'DEDICATED';
  clientId: string | null;
  prevStatus: string;
}

@Injectable()
export class RegisterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Consume el token de registro (un solo uso, atómico), emite la clave de instancia y adopta los
   * talleres anunciados. Cualquier fallo del token (inexistente, caducado, usado, instancia
   * borrada) da el mismo 401.
   */
  async register(dto: RegisterDto, meta: RequestMeta, now = new Date()) {
    const tokenHash = hashRegistrationToken(dto.registrationToken);
    const { key, hash: keyHash } = generateInstanceKey();
    const fromStates = systemStatesFrom('instance', 'ACTIVE');

    return this.prisma.$transaction(async (tx) => {
      // El bloqueo del CTE hace que dos registros simultáneos con el mismo token se serialicen:
      // el segundo vuelve a evaluar el WHERE tras el commit del primero y no encuentra fila.
      const consumed = await tx.$queryRaw<Consumed[]>`
        WITH old AS (
          SELECT "id", "status"::text AS "status" FROM "Instance"
          WHERE "registrationTokenHash" = ${tokenHash}
            AND "registrationTokenExpiresAt" > ${now}
            AND "status" <> 'DELETED'
          FOR UPDATE
        )
        UPDATE "Instance" i SET
          "registrationTokenHash" = NULL,
          "registrationTokenExpiresAt" = NULL,
          "keyHash" = ${keyHash},
          "previousKeyHash" = NULL,
          "previousKeyExpiresAt" = NULL,
          "keyRotationPending" = false,
          "keyRotationRequestedAt" = NULL,
          "status" = CASE WHEN old."status" = ANY(${fromStates}::text[])
                          THEN 'ACTIVE'::"InstanceStatus" ELSE i."status" END,
          "statusChangedAt" = CASE WHEN old."status" = ANY(${fromStates}::text[])
                                   THEN ${now} ELSE i."statusChangedAt" END,
          "updatedAt" = ${now}
        FROM old
        WHERE i."id" = old."id"
        RETURNING i."id", i."type"::text AS "type", i."clientId", old."status" AS "prevStatus"`;
      if (consumed.length === 0) {
        throw new UnauthorizedException(UNAUTHORIZED_MESSAGE);
      }
      const instance = consumed[0];
      const activated = fromStates.includes(instance.prevStatus);

      await this.audit.record(
        {
          action: 'instance.registered',
          entityType: 'Instance',
          entityId: instance.id,
          before: { status: instance.prevStatus },
          after: {
            status: activated ? 'ACTIVE' : instance.prevStatus,
            appVersion: dto.appVersion ?? null,
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );

      const tenants = await this.adopt(tx, instance, dto, meta, now);
      return {
        contractVersion: CONTRACT_VERSION,
        instanceId: instance.id,
        instanceKey: key,
        tenants,
      };
    });
  }

  /** Idempotente: el mismo `adoptionId` devuelve siempre el mismo `platformRef`. */
  private async adopt(
    tx: Prisma.TransactionClient,
    instance: Consumed,
    dto: RegisterDto,
    meta: RequestMeta,
    now: Date,
  ) {
    const wanted = new Map<string, number | null>();
    for (const item of dto.tenants ?? []) {
      // Defensa en profundidad: el DTO ya lo exige, pero nunca se inserta un valor que no sea string.
      if (typeof item?.adoptionId !== 'string') continue;
      const id = item.adoptionId;
      if (!wanted.has(id)) wanted.set(id, item.activeUsers ?? null);
    }
    if (wanted.size === 0) return [];

    const adoptionIds = [...wanted.keys()];
    const rows = adoptionIds.map((adoptionId) => {
      const platformRef = randomUUID();
      return {
        id: randomUUID(),
        platformRef,
        adoptionId,
        // Marcador: el equipo pone el nombre real al asignarlo. La instancia nunca renombra.
        name: `Taller adoptado · ${platformRef.slice(0, 8)}`,
        activeUsers: wanted.get(adoptionId),
      };
    });

    const inserted = await tx.$queryRaw<{ id: string; adoptionId: string }[]>`
      INSERT INTO "ManagedTenant" (
        "id", "instanceId", "clientId", "name", "platformRef", "adoptionId", "status",
        "reportedActiveUsers", "reportedAt", "statusChangedAt", "createdAt", "updatedAt"
      )
      SELECT v."id", ${instance.id}, ${instance.type === 'DEDICATED' ? instance.clientId : null},
             v."name", v."ref", v."adoptionId", 'ADOPTED'::"ManagedTenantStatus",
             v."users", ${now}, ${now}, ${now}, ${now}
      FROM unnest(
        ${rows.map((r) => r.id)}::text[], ${rows.map((r) => r.name)}::text[],
        ${rows.map((r) => r.platformRef)}::text[], ${rows.map((r) => r.adoptionId)}::text[],
        ${rows.map((r) => r.activeUsers)}::int[]
      ) AS v("id", "name", "ref", "adoptionId", "users")
      ON CONFLICT ("instanceId", "adoptionId") DO NOTHING
      RETURNING "id", "adoptionId"`;

    for (const row of inserted) {
      await this.audit.record(
        {
          action: 'tenant.adopted',
          entityType: 'ManagedTenant',
          entityId: row.id,
          after: { instanceId: instance.id, status: 'ADOPTED' },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
    }

    const all = await tx.managedTenant.findMany({
      where: { instanceId: instance.id, adoptionId: { in: adoptionIds } },
      select: { adoptionId: true, platformRef: true },
    });
    const refs = new Map(all.map((t) => [t.adoptionId, t.platformRef]));
    // En el orden en que los envió la instancia.
    return (dto.tenants ?? [])
      .map((t) => t?.adoptionId)
      .filter((id): id is string => typeof id === 'string')
      .filter((id, index, list) => list.indexOf(id) === index)
      .map((adoptionId) => ({ adoptionId, ref: refs.get(adoptionId) }));
  }
}
