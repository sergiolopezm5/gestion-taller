import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { AuthContext } from '../common/auth-context';
import { pageArgs, pageResult } from '../common/dto/pagination.dto';
import { RequestMeta } from '../common/http/request-meta';
import { lockActiveClient } from '../clients/lib/lock-client';
import { createAutomaticLicense } from '../licenses/lib/create-license';
import { issueActivationCode } from '../lifecycle/secrets';
import { assertAssignable, assertTransition } from '../lifecycle/transitions';
import { PrismaService } from '../prisma/prisma.service';
import {
  AssignTenantDto,
  CreateTenantDto,
  ListTenantsDto,
  UpdateTenantDto,
} from './dto/tenant.dto';

/** Nunca incluye hashes: solo si hay código y cuándo caduca. */
const VIEW = {
  id: true,
  instanceId: true,
  instance: { select: { id: true, name: true, type: true } },
  clientId: true,
  client: { select: { id: true, name: true } },
  name: true,
  platformRef: true,
  ownerEmail: true,
  ownerActivated: true,
  status: true,
  activationCodeHash: true,
  activationCodeExpiresAt: true,
  reportedActiveUsers: true,
  reportedFeatures: true,
  reportedAt: true,
  statusReason: true,
  statusChangedAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ManagedTenantSelect;

type Row = Prisma.ManagedTenantGetPayload<{ select: typeof VIEW }>;

function toView({ activationCodeHash, ...row }: Row) {
  return { ...row, hasActivationCode: !!activationCodeHash };
}

type Transition = { reason: string };

@Injectable()
export class ManagedTenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(instanceId: string, query: ListTenantsDto) {
    await this.assertInstance(this.prisma, instanceId);
    const where: Prisma.ManagedTenantWhereInput = {
      instanceId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { ownerEmail: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.managedTenant.count({ where }),
      this.prisma.managedTenant.findMany({
        where,
        select: VIEW,
        orderBy: [{ status: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
    ]);
    return pageResult(rows.map(toView), total, query);
  }

  async get(instanceId: string, id: string) {
    const row = await this.prisma.managedTenant.findFirst({
      where: { id, instanceId },
      select: VIEW,
    });
    if (!row) throw new NotFoundException('Taller no encontrado.');
    return toView(row);
  }

  /** Alta de un taller en la SaaS: queda PENDING y devuelve el código de activación una vez (CU1). */
  async create(
    actor: AuthContext,
    instanceId: string,
    dto: CreateTenantDto,
    meta: RequestMeta,
  ) {
    const code = issueActivationCode();
    const row = await this.prisma.$transaction(async (tx) => {
      // FOR SHARE: una baja o suspensión de la instancia a la vez espera a este alta.
      const instances = await tx.$queryRaw<
        { type: string; status: string }[]
      >`SELECT "type"::text AS "type", "status"::text AS "status" FROM "Instance" WHERE "id" = ${instanceId} FOR SHARE`;
      const instance = instances[0];
      if (!instance) throw new NotFoundException('Instancia no encontrada.');
      if (instance.type !== 'SAAS') {
        throw new ConflictException(
          'Los talleres de una instalación dedicada los crea el instalador.',
        );
      }
      if (instance.status === 'SUSPENDED' || instance.status === 'DELETED') {
        throw new ConflictException(
          'La instancia está suspendida o dada de baja: no admite talleres nuevos.',
        );
      }
      await lockActiveClient(tx, dto.clientId);
      const created = await tx.managedTenant.create({
        data: {
          instanceId,
          clientId: dto.clientId,
          name: dto.name,
          platformRef: randomUUID(),
          ownerEmail: dto.ownerEmail,
          status: 'PENDING',
          activationCodeHash: code.hash,
          activationCodeExpiresAt: code.expiresAt,
        },
        select: VIEW,
      });
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'tenant.created',
          entityType: 'ManagedTenant',
          entityId: created.id,
          after: {
            instanceId,
            clientId: created.clientId,
            name: created.name,
            ownerEmail: created.ownerEmail,
            // Nunca el código ni su hash; solo cuándo caduca.
            expiresAt: code.expiresAt,
          },
          ...meta,
        },
        tx,
      );
      // Licencia automática (plan elegido o predeterminado) en la misma transacción.
      const license = await createAutomaticLicense(tx, {
        actor,
        meta,
        audit: this.audit,
        scope: 'TENANT',
        targetId: created.id,
        clientId: dto.clientId,
        planId: dto.planId,
      });
      return { created, license };
    });
    return {
      tenant: toView(row.created),
      secret: code.secret,
      license: row.license,
    };
  }

  async update(
    actor: AuthContext,
    instanceId: string,
    id: string,
    dto: UpdateTenantDto,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.managedTenant.findFirst({
        where: { id, instanceId },
        select: VIEW,
      });
      if (!current) throw new NotFoundException('Taller no encontrado.');
      if (current.status === 'DELETED') {
        throw new ConflictException('El taller está dado de baja.');
      }
      if (current.name === dto.name) return toView(current);
      const { count } = await tx.managedTenant.updateMany({
        where: { id, instanceId, status: { not: 'DELETED' } },
        data: { name: dto.name },
      });
      if (count === 0) {
        throw new ConflictException('El taller está dado de baja.');
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'tenant.updated',
          entityType: 'ManagedTenant',
          entityId: id,
          before: { name: current.name },
          after: { name: dto.name },
          ...meta,
        },
        tx,
      );
      return toView(
        await tx.managedTenant.findUniqueOrThrow({
          where: { id },
          select: VIEW,
        }),
      );
    });
  }

  /** Asigna cliente y nombre a un taller ADOPTED y lo pasa a ACTIVE (único camino panel). */
  async assign(
    actor: AuthContext,
    instanceId: string,
    id: string,
    dto: AssignTenantDto,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const [instance] = await tx.$queryRaw<
        { type: string; status: string; clientId: string | null }[]
      >`SELECT "type"::text AS "type", "status"::text AS "status", "clientId" FROM "Instance" WHERE "id" = ${instanceId} FOR SHARE`;
      if (!instance) throw new NotFoundException('Instancia no encontrada.');
      if (instance.status === 'DELETED') {
        throw new ConflictException('La instancia está dada de baja.');
      }
      const current = await tx.managedTenant.findFirst({
        where: { id, instanceId },
        select: { status: true, name: true, clientId: true },
      });
      if (!current) throw new NotFoundException('Taller no encontrado.');
      assertAssignable(current.status);
      if (instance.type === 'SAAS') {
        await lockActiveClient(tx, dto.clientId);
      } else if (dto.clientId !== instance.clientId) {
        throw new BadRequestException(
          'En una instalación dedicada el cliente es el de la instancia.',
        );
      }
      const { count } = await tx.managedTenant.updateMany({
        where: { id, instanceId, status: 'ADOPTED' },
        data: {
          name: dto.name,
          clientId: dto.clientId,
          status: 'ACTIVE',
          statusChangedAt: new Date(),
        },
      });
      if (count === 0) {
        throw new ConflictException(
          'El estado del taller cambió mientras tanto. Recarga e inténtalo de nuevo.',
        );
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'tenant.assigned',
          entityType: 'ManagedTenant',
          entityId: id,
          before: {
            status: 'ADOPTED',
            name: current.name,
            clientId: current.clientId,
          },
          after: {
            status: 'ACTIVE',
            name: dto.name,
            clientId: dto.clientId,
            instanceId,
          },
          ...meta,
        },
        tx,
      );
      // Solo en la SaaS: en una dedicada manda la licencia de la instancia.
      const license =
        instance.type === 'SAAS'
          ? await createAutomaticLicense(tx, {
              actor,
              meta,
              audit: this.audit,
              scope: 'TENANT',
              targetId: id,
              clientId: dto.clientId,
              planId: dto.planId,
            })
          : null;
      return {
        ...toView(
          await tx.managedTenant.findUniqueOrThrow({
            where: { id },
            select: VIEW,
          }),
        ),
        license,
      };
    });
  }

  /** Regenera el código (invalida el anterior). Solo OWNER; solo si el taller sigue PENDING sin activar (D-036). */
  async regenerateActivationCode(
    actor: AuthContext,
    instanceId: string,
    id: string,
    meta: RequestMeta,
  ) {
    const code = issueActivationCode();
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.managedTenant.findFirst({
        where: { id, instanceId },
        select: { id: true },
      });
      if (!current) throw new NotFoundException('Taller no encontrado.');
      const { count } = await tx.managedTenant.updateMany({
        where: { id, instanceId, status: 'PENDING', ownerActivated: false },
        data: {
          activationCodeHash: code.hash,
          activationCodeExpiresAt: code.expiresAt,
        },
      });
      if (count === 0) {
        throw new ConflictException(
          'El código solo se puede regenerar mientras el taller está pendiente y sin activar.',
        );
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'tenant.activation_code_issued',
          entityType: 'ManagedTenant',
          entityId: id,
          after: { instanceId, expiresAt: code.expiresAt },
          ...meta,
        },
        tx,
      );
    });
    return { secret: code.secret, expiresAt: code.expiresAt };
  }

  suspend(
    actor: AuthContext,
    instanceId: string,
    id: string,
    dto: Transition,
    meta: RequestMeta,
  ) {
    return this.transition(actor, instanceId, id, 'SUSPENDED', dto, meta);
  }

  reactivate(
    actor: AuthContext,
    instanceId: string,
    id: string,
    dto: Transition,
    meta: RequestMeta,
  ) {
    return this.transition(actor, instanceId, id, 'ACTIVE', dto, meta);
  }

  remove(
    actor: AuthContext,
    instanceId: string,
    id: string,
    dto: Transition,
    meta: RequestMeta,
  ) {
    return this.transition(actor, instanceId, id, 'DELETED', dto, meta);
  }

  private async transition(
    actor: AuthContext,
    instanceId: string,
    id: string,
    to: 'ACTIVE' | 'SUSPENDED' | 'DELETED',
    dto: Transition,
    meta: RequestMeta,
  ) {
    const action = {
      ACTIVE: 'tenant.reactivated',
      SUSPENDED: 'tenant.suspended',
      DELETED: 'tenant.deleted',
    }[to];
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.managedTenant.findFirst({
        where: { id, instanceId },
        select: { status: true },
      });
      if (!current) throw new NotFoundException('Taller no encontrado.');
      assertTransition('tenant', current.status, to);
      const now = new Date();
      const { count } = await tx.managedTenant.updateMany({
        where: { id, instanceId, status: current.status },
        data: {
          status: to,
          statusReason: to === 'ACTIVE' ? null : dto.reason,
          statusChangedAt: now,
          ...(to === 'DELETED'
            ? {
                deletedAt: now,
                activationCodeHash: null,
                activationCodeExpiresAt: null,
              }
            : {}),
        },
      });
      if (count === 0) {
        throw new ConflictException(
          'El estado del taller cambió mientras tanto. Recarga e inténtalo de nuevo.',
        );
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action,
          entityType: 'ManagedTenant',
          entityId: id,
          before: { status: current.status },
          after: { status: to, reason: dto.reason, instanceId },
          ...meta,
        },
        tx,
      );
      return toView(
        await tx.managedTenant.findUniqueOrThrow({
          where: { id },
          select: VIEW,
        }),
      );
    });
  }

  private async assertInstance(
    db: Prisma.TransactionClient | PrismaService,
    instanceId: string,
  ) {
    const found = await db.instance.findUnique({
      where: { id: instanceId },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Instancia no encontrada.');
  }
}
