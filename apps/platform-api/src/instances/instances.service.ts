import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthContext } from '../common/auth-context';
import { pageArgs, pageResult } from '../common/dto/pagination.dto';
import { RequestMeta } from '../common/http/request-meta';
import { lockActiveClient } from '../clients/lib/lock-client';
import { issueRegistrationToken } from '../lifecycle/secrets';
import { assertTransition } from '../lifecycle/transitions';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateDedicatedInstanceDto,
  CreateSaasInstanceDto,
  ListInstancesDto,
  UpdateInstanceDto,
} from './dto/instance.dto';

/** Nunca incluye hashes: solo si hay token y cuándo caduca. */
const VIEW = {
  id: true,
  name: true,
  type: true,
  status: true,
  clientId: true,
  client: { select: { id: true, name: true } },
  timezone: true,
  updateDeadlineDays: true,
  updateWindow: true,
  registrationTokenHash: true,
  registrationTokenExpiresAt: true,
  currentVersion: true,
  lastContactAt: true,
  statusReason: true,
  statusChangedAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.InstanceSelect;

type Row = Prisma.InstanceGetPayload<{ select: typeof VIEW }>;

export function toView({ registrationTokenHash, ...row }: Row) {
  return { ...row, hasRegistrationToken: !!registrationTokenHash };
}

const SETTINGS = [
  'name',
  'timezone',
  'updateDeadlineDays',
  'updateWindow',
] as const;

@Injectable()
export class InstancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListInstancesDto) {
    const where: Prisma.InstanceWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.clientId ? { clientId: query.clientId } : {}),
      ...(query.search
        ? { name: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.instance.count({ where }),
      this.prisma.instance.findMany({
        where,
        select: VIEW,
        orderBy: [{ status: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
    ]);
    return pageResult(rows.map(toView), total, query);
  }

  async get(id: string) {
    const row = await this.prisma.instance.findUnique({
      where: { id },
      select: VIEW,
    });
    if (!row) throw new NotFoundException('Instancia no encontrada.');
    const groups = await this.prisma.managedTenant.groupBy({
      by: ['status'],
      where: { instanceId: id },
      _count: { _all: true },
    });
    return {
      ...toView(row),
      tenantCounts: Object.fromEntries(
        groups.map((g) => [g.status, g._count._all]),
      ),
    };
  }

  /** Alta de una instancia dedicada: devuelve el token de registro una sola vez. */
  async createDedicated(
    actor: AuthContext,
    dto: CreateDedicatedInstanceDto,
    meta: RequestMeta,
  ) {
    const token = issueRegistrationToken();
    const row = await this.prisma.$transaction(async (tx) => {
      await lockActiveClient(tx, dto.clientId);
      const created = await tx.instance.create({
        data: {
          name: dto.name,
          type: 'DEDICATED',
          status: 'PENDING_REGISTRATION',
          clientId: dto.clientId,
          ...this.settingsData(dto),
          registrationTokenHash: token.hash,
          registrationTokenExpiresAt: token.expiresAt,
        },
        select: VIEW,
      });
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'instance.created',
          entityType: 'Instance',
          entityId: created.id,
          after: {
            name: created.name,
            type: created.type,
            clientId: created.clientId,
            timezone: created.timezone,
            updateDeadlineDays: created.updateDeadlineDays,
            updateWindow: created.updateWindow,
            // `expiresAt`: las claves con "token" las borra el sanitizador de auditoría.
            expiresAt: token.expiresAt,
          },
          ...meta,
        },
        tx,
      );
      return created;
    });
    return { instance: toView(row), secret: token.secret };
  }

  /**
   * Alta de la instancia SaaS (una sola no borrada, índice único parcial). Es la propia
   * infraestructura de la plataforma: no lleva token de registro y nace ACTIVE.
   */
  async createSaas(
    actor: AuthContext,
    dto: CreateSaasInstanceDto,
    meta: RequestMeta,
  ) {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.instance.create({
          data: {
            name: dto.name,
            type: 'SAAS',
            status: 'ACTIVE',
            statusChangedAt: new Date(),
            ...this.settingsData(dto),
          },
          select: VIEW,
        });
        await this.audit.record(
          {
            actorId: actor.user.id,
            action: 'instance.created',
            entityType: 'Instance',
            entityId: created.id,
            after: {
              name: created.name,
              type: created.type,
              timezone: created.timezone,
              updateDeadlineDays: created.updateDeadlineDays,
              updateWindow: created.updateWindow,
            },
            ...meta,
          },
          tx,
        );
        return created;
      });
      return { instance: toView(row) };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ya existe una instancia SaaS.');
      }
      throw error;
    }
  }

  async update(
    actor: AuthContext,
    id: string,
    dto: UpdateInstanceDto,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.instance.findUnique({
        where: { id },
        select: VIEW,
      });
      if (!current) throw new NotFoundException('Instancia no encontrada.');
      if (current.status === 'DELETED') {
        throw new ConflictException('La instancia está dada de baja.');
      }
      const data: Prisma.InstanceUpdateManyMutationInput = {};
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      for (const field of SETTINGS) {
        const value = dto[field];
        if (value === undefined || value === null || value === current[field]) {
          continue;
        }
        (data as Record<string, unknown>)[field] = value;
        before[field] = current[field];
        after[field] = value;
      }
      if (Object.keys(data).length === 0) return toView(current);
      const { count } = await tx.instance.updateMany({
        where: { id, status: { not: 'DELETED' } },
        data,
      });
      if (count === 0) {
        throw new ConflictException('La instancia está dada de baja.');
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'instance.updated',
          entityType: 'Instance',
          entityId: id,
          before,
          after,
          ...meta,
        },
        tx,
      );
      return toView(
        await tx.instance.findUniqueOrThrow({ where: { id }, select: VIEW }),
      );
    });
  }

  /** Regenera el token de registro (invalida el anterior). Solo dedicadas pendientes de registro. */
  async regenerateRegistrationToken(
    actor: AuthContext,
    id: string,
    meta: RequestMeta,
  ) {
    const token = issueRegistrationToken();
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.instance.findUnique({
        where: { id },
        select: { type: true, status: true },
      });
      if (!current) throw new NotFoundException('Instancia no encontrada.');
      if (current.type !== 'DEDICATED') {
        throw new ConflictException(
          'Solo las instancias dedicadas tienen token de registro.',
        );
      }
      const { count } = await tx.instance.updateMany({
        where: { id, type: 'DEDICATED', status: 'PENDING_REGISTRATION' },
        data: {
          registrationTokenHash: token.hash,
          registrationTokenExpiresAt: token.expiresAt,
        },
      });
      if (count === 0) {
        throw new ConflictException(
          'La instancia ya no está pendiente de registro.',
        );
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'instance.registration_token_issued',
          entityType: 'Instance',
          entityId: id,
          after: { expiresAt: token.expiresAt },
          ...meta,
        },
        tx,
      );
    });
    return { secret: token.secret, expiresAt: token.expiresAt };
  }

  suspend(
    actor: AuthContext,
    id: string,
    dto: { reason: string; confirmName?: string },
    meta: RequestMeta,
  ) {
    return this.transition(actor, id, 'SUSPENDED', dto, meta);
  }

  reactivate(
    actor: AuthContext,
    id: string,
    dto: { reason: string; confirmName?: string },
    meta: RequestMeta,
  ) {
    return this.transition(actor, id, 'ACTIVE', dto, meta);
  }

  remove(
    actor: AuthContext,
    id: string,
    dto: { reason: string; confirmName?: string },
    meta: RequestMeta,
  ) {
    return this.transition(actor, id, 'DELETED', dto, meta);
  }

  /**
   * Suspender, reactivar o dar de baja. La baja borra los hashes de token y pasa sus talleres
   * a DELETED en la misma transacción (D-057). Suspender no toca a los talleres.
   */
  private async transition(
    actor: AuthContext,
    id: string,
    to: 'ACTIVE' | 'SUSPENDED' | 'DELETED',
    dto: { reason: string; confirmName?: string },
    meta: RequestMeta,
  ) {
    const action = {
      ACTIVE: 'instance.reactivated',
      SUSPENDED: 'instance.suspended',
      DELETED: 'instance.deleted',
    }[to];
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.instance.findUnique({
        where: { id },
        select: { id: true, name: true, type: true, status: true },
      });
      if (!current) throw new NotFoundException('Instancia no encontrada.');
      assertTransition('instance', current.status, to);
      if (current.type === 'SAAS' && to !== 'ACTIVE') {
        if (dto.confirmName !== current.name) {
          throw new BadRequestException(
            'Para confirmar, escribe el nombre exacto de la instancia (confirmName).',
          );
        }
      }
      const now = new Date();
      const { count } = await tx.instance.updateMany({
        where: { id, status: current.status },
        data: {
          status: to,
          statusReason: to === 'ACTIVE' ? null : dto.reason,
          statusChangedAt: now,
          ...(to === 'DELETED'
            ? {
                deletedAt: now,
                registrationTokenHash: null,
                registrationTokenExpiresAt: null,
              }
            : {}),
        },
      });
      if (count === 0) {
        throw new ConflictException(
          'El estado de la instancia cambió mientras tanto. Recarga e inténtalo de nuevo.',
        );
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action,
          entityType: 'Instance',
          entityId: id,
          before: { status: current.status },
          after: { status: to, reason: dto.reason },
          ...meta,
        },
        tx,
      );
      if (to === 'DELETED')
        await this.cascadeDelete(tx, actor, id, dto.reason, meta, now);
      return toView(
        await tx.instance.findUniqueOrThrow({ where: { id }, select: VIEW }),
      );
    });
  }

  private async cascadeDelete(
    tx: Prisma.TransactionClient,
    actor: AuthContext,
    instanceId: string,
    reason: string,
    meta: RequestMeta,
    now: Date,
  ) {
    // Bloquea los talleres vivos: una baja individual concurrente espera y no se audita dos veces.
    const tenants = await tx.$queryRaw<{ id: string; status: string }[]>`
      SELECT "id", "status"::text AS "status" FROM "ManagedTenant"
      WHERE "instanceId" = ${instanceId} AND "status" <> 'DELETED'
      FOR UPDATE`;
    if (tenants.length === 0) return;
    await tx.managedTenant.updateMany({
      where: {
        id: { in: tenants.map((t) => t.id) },
        status: { not: 'DELETED' },
      },
      data: {
        status: 'DELETED',
        statusReason: reason,
        statusChangedAt: now,
        deletedAt: now,
        activationCodeHash: null,
        activationCodeExpiresAt: null,
      },
    });
    for (const tenant of tenants) {
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'tenant.deleted',
          entityType: 'ManagedTenant',
          entityId: tenant.id,
          before: { status: tenant.status },
          after: { status: 'DELETED', reason, instanceId, cascade: true },
          ...meta,
        },
        tx,
      );
    }
  }

  private settingsData(dto: {
    timezone?: string;
    updateDeadlineDays?: number;
    updateWindow?: string;
  }) {
    return {
      ...(dto.timezone ? { timezone: dto.timezone } : {}),
      ...(dto.updateDeadlineDays !== undefined
        ? { updateDeadlineDays: dto.updateDeadlineDays }
        : {}),
      ...(dto.updateWindow ? { updateWindow: dto.updateWindow } : {}),
    };
  }
}
