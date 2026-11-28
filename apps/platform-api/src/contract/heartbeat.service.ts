import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { RequestMeta } from '../common/http/request-meta';
import { systemStatesFrom } from '../lifecycle/transitions';
import { PrismaService } from '../prisma/prisma.service';
import { raiseAlert } from './alerts';
import { InstanceAuth } from './contract.decorators';
import { HeartbeatDto } from './dto/heartbeat.dto';
import { UNAUTHORIZED_MESSAGE } from './guards/instance-auth.guard';
import {
  buildStableState,
  CONTRACT_VERSION,
  DesiredLicense,
  stateHash,
  withEnvelope,
} from './lib/desired-state';
import { matchKey } from './lib/instance-key';
import { buildReportedState } from './lib/reported-state';
import { SigningService } from './signing/signing.service';

/** Tolerancia de reloj para un `lastApplied.iat` "del futuro". */
const FUTURE_IAT_TOLERANCE_S = 5 * 60;
const ORIGIN_WINDOW_MS = 5 * 60_000;
const ROTATION_STALE_MS = 24 * 60 * 60_000;

const LICENSE_SELECT = {
  select: {
    featureOverrides: true,
    plan: { select: { code: true, features: true } },
  },
} satisfies { select: Prisma.LicenseSelect };

function toDesiredLicense(
  license: Prisma.LicenseGetPayload<typeof LICENSE_SELECT> | null,
): DesiredLicense | null {
  return license
    ? {
        planCode: license.plan.code,
        planFeatures: license.plan.features,
        featureOverrides: license.featureOverrides,
      }
    : null;
}

interface Locked {
  id: string;
  type: 'SAAS' | 'DEDICATED';
  status: string;
  keyHash: string | null;
  previousKeyHash: string | null;
  previousKeyExpiresAt: Date | null;
  keyRotationPending: boolean;
  keyRotationRequestedAt: Date | null;
  desiredSeq: number;
  desiredStateHash: string | null;
  currentVersion: string | null;
  lastContactAt: Date | null;
  lastContactIp: string | null;
  lastReportedState: Prisma.JsonValue;
}

@Injectable()
export class HeartbeatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly signing: SigningService,
  ) {}

  async heartbeat(
    auth: InstanceAuth,
    dto: HeartbeatDto,
    meta: RequestMeta,
    now = new Date(),
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Bloquea la fila: dos latidos simultáneos no duplican `seq` ni se pisan.
      const [inst] = await tx.$queryRaw<Locked[]>`
        SELECT "id", "type"::text AS "type", "status"::text AS "status", "keyHash",
               "previousKeyHash", "previousKeyExpiresAt", "keyRotationPending",
               "keyRotationRequestedAt", "desiredSeq", "desiredStateHash", "currentVersion",
               "lastContactAt", "lastContactIp", "lastReportedState"
        FROM "Instance" WHERE "id" = ${auth.instanceId} FOR UPDATE`;
      // La clave y el estado se comprueban otra vez ya con el bloqueo (revocación o baja en curso).
      if (
        !inst ||
        inst.status === 'DELETED' ||
        !matchKey(inst, auth.presentedHash, now)
      ) {
        throw new UnauthorizedException(UNAUTHORIZED_MESSAGE);
      }

      await this.raiseInstanceAlerts(tx, inst, dto, meta, now);
      await this.applyTenantReports(tx, inst, dto, now);

      const tenants = await tx.managedTenant.findMany({
        where: { instanceId: inst.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          platformRef: true,
          name: true,
          status: true,
          ownerEmail: true,
          ownerActivated: true,
          activationCodeHash: true,
          activationCodeExpiresAt: true,
          license: LICENSE_SELECT,
        },
      });
      // Una consulta por entidad (sin N+1), en la misma transacción que los talleres.
      const instanceLicense =
        inst.type === 'DEDICATED'
          ? await tx.license.findUnique({
              where: { instanceId: inst.id },
              select: LICENSE_SELECT.select,
            })
          : null;
      const stable = buildStableState({
        kid: this.signing.kid,
        instance: { id: inst.id, type: inst.type, status: inst.status },
        tenants: tenants.map(({ license, ...tenant }) => ({
          ...tenant,
          license: toDesiredLicense(license),
        })),
        instanceLicense: toDesiredLicense(instanceLicense),
        rotateKeyPending: inst.keyRotationPending,
      });
      const hash = stateHash(stable);
      const changed = hash !== inst.desiredStateHash;
      const seq = changed ? inst.desiredSeq + 1 : inst.desiredSeq;

      await tx.instance.update({
        where: { id: inst.id },
        data: {
          lastContactAt: now,
          lastContactIp: meta.ip?.slice(0, 64) ?? null,
          currentVersion: dto.appVersion ?? inst.currentVersion,
          lastReportedState: buildReportedState(
            dto,
            now,
            (
              inst.lastReportedState as {
                lastApplied?: { seq?: number; iat?: number };
              } | null
            )?.lastApplied,
            {
              maxSeq: inst.desiredSeq,
              maxIat: Math.floor(now.getTime() / 1000) + FUTURE_IAT_TOLERANCE_S,
            },
          ) as Prisma.InputJsonObject,
          ...(changed ? { desiredSeq: seq, desiredStateHash: hash } : {}),
        },
      });

      const desiredState = this.signing.sign(
        withEnvelope(stable, { nonce: dto.nonce, seq, now }),
      );
      return { contractVersion: CONTRACT_VERSION, desiredState };
    });
  }

  private async raiseInstanceAlerts(
    tx: Prisma.TransactionClient,
    inst: Locked,
    dto: HeartbeatDto,
    meta: RequestMeta,
    now: Date,
  ) {
    const previous = (
      inst.lastReportedState as {
        lastApplied?: { seq?: number; iat?: number };
      } | null
    )?.lastApplied;
    const reported = dto.lastApplied;
    const nowSec = Math.floor(now.getTime() / 1000);
    let regression: string | null = null;
    if (reported) {
      if (
        typeof previous?.seq === 'number' &&
        typeof previous?.iat === 'number' &&
        (reported.seq < previous.seq || reported.iat < previous.iat)
      ) {
        regression = `lastApplied retrocede: informa seq ${reported.seq} / iat ${reported.iat} y antes informó seq ${previous.seq} / iat ${previous.iat}.`;
      } else if (reported.seq > inst.desiredSeq) {
        regression = `lastApplied adelantado: informa seq ${reported.seq} y la plataforma solo ha emitido hasta ${inst.desiredSeq}.`;
      } else if (reported.iat > nowSec + FUTURE_IAT_TOLERANCE_S) {
        regression = `lastApplied adelantado: informa un iat (${reported.iat}) posterior a la hora de la plataforma.`;
      }
    }
    if (regression) {
      await raiseAlert(
        tx,
        this.audit,
        inst.id,
        'SEQ_REGRESSION',
        regression,
        now,
      );
    }

    if (
      inst.type === 'DEDICATED' &&
      meta.ip &&
      inst.lastContactIp &&
      inst.lastContactIp !== meta.ip &&
      inst.lastContactAt &&
      now.getTime() - inst.lastContactAt.getTime() < ORIGIN_WINDOW_MS
    ) {
      await raiseAlert(
        tx,
        this.audit,
        inst.id,
        'MULTIPLE_ORIGINS',
        `La misma clave se usó desde ${inst.lastContactIp} y ${meta.ip.slice(0, 64)} en menos de 5 minutos.`,
        now,
      );
    }

    if (
      inst.keyRotationPending &&
      inst.keyRotationRequestedAt &&
      now.getTime() - inst.keyRotationRequestedAt.getTime() > ROTATION_STALE_MS
    ) {
      await raiseAlert(
        tx,
        this.audit,
        inst.id,
        'KEY_ROTATION_STALE',
        'La rotación de clave lleva pendiente más de 24 horas.',
        now,
      );
    }
  }

  /** Solo toca talleres de ESTA instancia: una referencia ajena se ignora y genera alerta. */
  private async applyTenantReports(
    tx: Prisma.TransactionClient,
    inst: Locked,
    dto: HeartbeatDto,
    now: Date,
  ) {
    const reports = new Map<
      string,
      NonNullable<HeartbeatDto['tenants']>[number]
    >();
    for (const report of dto.tenants ?? []) {
      if (typeof report?.ref !== 'string') continue;
      if (!reports.has(report.ref)) reports.set(report.ref, report);
    }
    if (reports.size === 0) return;

    const own = await tx.managedTenant.findMany({
      where: { instanceId: inst.id, platformRef: { in: [...reports.keys()] } },
      select: {
        id: true,
        platformRef: true,
        status: true,
        ownerActivated: true,
      },
    });
    const byRef = new Map(own.map((t) => [t.platformRef, t]));
    const unknown = [...reports.keys()].filter((ref) => !byRef.has(ref));
    if (unknown.length > 0) {
      await raiseAlert(
        tx,
        this.audit,
        inst.id,
        'UNKNOWN_TENANT_REF',
        `${unknown.length} referencia(s) de taller desconocida(s): ${unknown.slice(0, 3).join(', ')}.`,
        now,
      );
    }

    const live = own.filter((t) => t.status !== 'DELETED');
    if (live.length === 0) return;

    await tx.$executeRaw`
      UPDATE "ManagedTenant" t SET
        "reportedActiveUsers" = COALESCE(v."users", t."reportedActiveUsers"),
        "reportedFeatures" = COALESCE(string_to_array(v."features", ','), t."reportedFeatures"),
        "reportedAt" = ${now},
        "updatedAt" = ${now}
      FROM unnest(
        ${live.map((t) => t.id)}::text[],
        ${live.map((t) => reports.get(t.platformRef).activeUsers ?? null)}::int[],
        ${live.map((t) => {
          const features = reports.get(t.platformRef).featuresInUse;
          return features ? features.join(',') : null;
        })}::text[]
      ) AS v("id", "users", "features")
      WHERE t."id" = v."id" AND t."instanceId" = ${inst.id} AND t."status" <> 'DELETED'`;

    // PENDING -> ACTIVE al reportarse por primera vez (transición de sistema).
    const fromStates = systemStatesFrom('tenant', 'ACTIVE');
    const activated = await tx.$queryRaw<{ id: string }[]>`
      UPDATE "ManagedTenant" SET
        "status" = 'ACTIVE'::"ManagedTenantStatus", "statusChangedAt" = ${now}, "updatedAt" = ${now}
      WHERE "instanceId" = ${inst.id} AND "id" = ANY(${live.map((t) => t.id)}::text[])
        AND "status"::text = ANY(${fromStates}::text[])
      RETURNING "id"`;
    for (const row of activated) {
      await this.audit.record(
        {
          action: 'tenant.activated',
          entityType: 'ManagedTenant',
          entityId: row.id,
          before: { status: 'PENDING' },
          after: { status: 'ACTIVE', by: 'system' },
        },
        tx,
      );
    }

    // El dueño ya se activó: se borran los hashes del código y `owner` desaparece del estado.
    const toActivate = live.filter(
      (t) =>
        !t.ownerActivated && reports.get(t.platformRef).ownerActivated === true,
    );
    if (toActivate.length > 0) {
      const done = await tx.$queryRaw<{ id: string }[]>`
        UPDATE "ManagedTenant" SET
          "ownerActivated" = true, "activationCodeHash" = NULL,
          "activationCodeExpiresAt" = NULL, "updatedAt" = ${now}
        WHERE "instanceId" = ${inst.id} AND "id" = ANY(${toActivate.map((t) => t.id)}::text[])
          AND "ownerActivated" = false AND "status" <> 'DELETED'
        RETURNING "id"`;
      for (const row of done) {
        await this.audit.record(
          {
            action: 'tenant.owner_activated',
            entityType: 'ManagedTenant',
            entityId: row.id,
            after: { ownerActivated: true, by: 'system' },
          },
          tx,
        );
      }
    }
  }
}
