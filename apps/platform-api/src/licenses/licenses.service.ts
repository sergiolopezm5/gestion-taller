import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LicenseScope, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthContext } from '../common/auth-context';
import { RequestMeta } from '../common/http/request-meta';
import { canonicalJson } from '../contract/signing/canonical';
import {
  effectiveFeatures,
  validateOverrides,
} from '../licensing/lib/features';
import { PrismaService } from '../prisma/prisma.service';
import { PutLicenseDto } from './dto/license.dto';
import { assertPlanActive, lockPlan } from './lib/create-license';
import { instanceIneligibility, tenantIneligibility } from './lib/eligibility';

/** Sin nada de la clave ni del JWS: solo la licencia y su plan. */
const LICENSE_VIEW = {
  id: true,
  scope: true,
  planId: true,
  featureOverrides: true,
  createdAt: true,
  updatedAt: true,
  plan: {
    select: { id: true, code: true, name: true, active: true, features: true },
  },
} satisfies Prisma.LicenseSelect;

type LicenseRow = Prisma.LicenseGetPayload<{ select: typeof LICENSE_VIEW }>;

export function toLicenseView(row: LicenseRow | null) {
  if (!row) return null;
  return {
    id: row.id,
    scope: row.scope,
    plan: {
      id: row.plan.id,
      code: row.plan.code,
      name: row.plan.name,
      active: row.plan.active,
    },
    featureOverrides: row.featureOverrides,
    features: effectiveFeatures(row.plan.features, row.featureOverrides),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toResponse(reason: string | null, row: LicenseRow | null) {
  return {
    eligible: reason === null,
    ineligibleReason: reason,
    license: toLicenseView(row),
  };
}

interface Target {
  scope: LicenseScope;
  targetId: string;
  clientId: string;
}

@Injectable()
export class LicensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getForInstance(instanceId: string) {
    const instance = await this.prisma.instance.findUnique({
      where: { id: instanceId },
      select: {
        type: true,
        status: true,
        license: { select: LICENSE_VIEW },
      },
    });
    if (!instance) throw new NotFoundException('Instancia no encontrada.');
    return toResponse(instanceIneligibility(instance), instance.license);
  }

  async getForTenant(instanceId: string, tenantId: string) {
    const tenant = await this.prisma.managedTenant.findFirst({
      where: { id: tenantId, instanceId },
      select: {
        status: true,
        clientId: true,
        instance: { select: { type: true, status: true } },
        license: { select: LICENSE_VIEW },
      },
    });
    if (!tenant) throw new NotFoundException('Taller no encontrado.');
    return toResponse(
      tenantIneligibility(tenant.instance, tenant),
      tenant.license,
    );
  }

  async putForInstance(
    actor: AuthContext,
    instanceId: string,
    dto: PutLicenseDto,
    meta: RequestMeta,
  ) {
    const overrides = this.parseOverrides(dto);
    return this.run(() =>
      this.prisma.$transaction(async (tx) => {
        // FOR SHARE: una baja de la instancia a la vez espera a esta licencia.
        const [instance] = await tx.$queryRaw<
          { type: string; status: string; clientId: string | null }[]
        >`SELECT "type"::text AS "type", "status"::text AS "status", "clientId"
          FROM "Instance" WHERE "id" = ${instanceId} FOR SHARE`;
        if (!instance) throw new NotFoundException('Instancia no encontrada.');
        const reason = instanceIneligibility(instance);
        if (reason || !instance.clientId) {
          throw new ConflictException(
            reason ?? 'La instancia no tiene cliente.',
          );
        }
        return this.upsert(
          tx,
          actor,
          {
            scope: 'INSTANCE',
            targetId: instanceId,
            clientId: instance.clientId,
          },
          dto,
          overrides,
          meta,
        );
      }),
    );
  }

  async putForTenant(
    actor: AuthContext,
    instanceId: string,
    tenantId: string,
    dto: PutLicenseDto,
    meta: RequestMeta,
  ) {
    const overrides = this.parseOverrides(dto);
    return this.run(() =>
      this.prisma.$transaction(async (tx) => {
        const [instance] = await tx.$queryRaw<
          { type: string; status: string }[]
        >`SELECT "type"::text AS "type", "status"::text AS "status"
          FROM "Instance" WHERE "id" = ${instanceId} FOR SHARE`;
        if (!instance) throw new NotFoundException('Instancia no encontrada.');
        // El taller se busca en ESTA instancia: un id de otra instancia da 404.
        const [tenant] = await tx.$queryRaw<
          { status: string; clientId: string | null }[]
        >`SELECT "status"::text AS "status", "clientId"
          FROM "ManagedTenant"
          WHERE "id" = ${tenantId} AND "instanceId" = ${instanceId} FOR SHARE`;
        if (!tenant) throw new NotFoundException('Taller no encontrado.');
        const reason = tenantIneligibility(instance, tenant);
        if (reason || !tenant.clientId) {
          throw new ConflictException(reason ?? 'El taller no tiene cliente.');
        }
        return this.upsert(
          tx,
          actor,
          { scope: 'TENANT', targetId: tenantId, clientId: tenant.clientId },
          dto,
          overrides,
          meta,
        );
      }),
    );
  }

  private parseOverrides(dto: PutLicenseDto) {
    const check = validateOverrides(dto.featureOverrides);
    if (check.ok === false) throw new BadRequestException(check.error);
    return check.value as Prisma.InputJsonObject;
  }

  /** Una alta simultánea de la misma licencia choca con el índice único: 409. */
  private async run<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya existe una licencia: otro cambio simultáneo la creó. Recarga e inténtalo de nuevo.',
        );
      }
      throw error;
    }
  }

  private async upsert(
    tx: Prisma.TransactionClient,
    actor: AuthContext,
    target: Target,
    dto: PutLicenseDto,
    overrides: Prisma.InputJsonObject,
    meta: RequestMeta,
  ) {
    const key =
      target.scope === 'INSTANCE'
        ? { instanceId: target.targetId }
        : { tenantId: target.targetId };
    // Bloquea la licencia ANTES de leerla: dos PUT simultáneos se serializan y el segundo ve el
    // plan y las sobrescrituras ya cambiados (si no, podría devolverla a un plan desactivado y
    // auditar un `before` falso). Después, el plan (orden fijo: licencia, plan).
    if (target.scope === 'INSTANCE') {
      await tx.$queryRaw`SELECT "id" FROM "License" WHERE "instanceId" = ${target.targetId} FOR UPDATE`;
    } else {
      await tx.$queryRaw`SELECT "id" FROM "License" WHERE "tenantId" = ${target.targetId} FOR UPDATE`;
    }
    const current = await tx.license.findUnique({
      where: key,
      select: LICENSE_VIEW,
    });
    const plan = await lockPlan(tx, dto.planId);
    // Un plan desactivado no admite licencias nuevas ni cambios a él; quien ya lo usa puede
    // seguir con él y cambiar sus sobrescrituras.
    if (!current || current.planId !== plan.id) assertPlanActive(plan);

    if (!current) {
      const created = await tx.license.create({
        data: {
          scope: target.scope,
          planId: plan.id,
          clientId: target.clientId,
          featureOverrides: overrides,
          ...key,
        },
        select: { id: true },
      });
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'license.created',
          entityType: 'License',
          entityId: created.id,
          after: {
            scope: target.scope,
            ...key,
            clientId: target.clientId,
            plan: plan.code,
            featureOverrides: overrides,
            reason: dto.reason,
          },
          ...meta,
        },
        tx,
      );
      return this.respond(tx, created.id);
    }

    if (
      current.planId === plan.id &&
      canonicalJson(current.featureOverrides) === canonicalJson(overrides)
    ) {
      return toResponse(null, current);
    }
    await tx.license.update({
      where: { id: current.id },
      data: { planId: plan.id, featureOverrides: overrides },
    });
    await this.audit.record(
      {
        actorId: actor.user.id,
        action: 'license.updated',
        entityType: 'License',
        entityId: current.id,
        before: {
          plan: current.plan.code,
          featureOverrides: current.featureOverrides,
        },
        after: {
          plan: plan.code,
          featureOverrides: overrides,
          reason: dto.reason,
        },
        ...meta,
      },
      tx,
    );
    return this.respond(tx, current.id);
  }

  private async respond(tx: Prisma.TransactionClient, id: string) {
    return toResponse(
      null,
      await tx.license.findUniqueOrThrow({
        where: { id },
        select: LICENSE_VIEW,
      }),
    );
  }
}
