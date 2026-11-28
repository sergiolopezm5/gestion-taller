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
import { createAutomaticLicense } from '../licenses/lib/create-license';
import { issueRegistrationToken } from '../lifecycle/secrets';
import { assertTransition } from '../lifecycle/transitions';
import { ListAlertsDto } from './dto/instance.dto';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateDedicatedInstanceDto,
  CreateSaasInstanceDto,
  ListInstancesDto,
  UpdateInstanceDto,
} from './dto/instance.dto';

/** Nunca incluye hashes: solo si hay token o clave y cuándo caduca. */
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
  keyHash: true,
  keyRotationPending: true,
  keyRotationRequestedAt: true,
  currentVersion: true,
  lastContactAt: true,
  lastContactIp: true,
  lastReportedState: true,
  _count: { select: { alerts: { where: { resolvedAt: null } } } },
  statusReason: true,
  statusChangedAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.InstanceSelect;

type Row = Prisma.InstanceGetPayload<{ select: typeof VIEW }>;

export function toView({
  registrationTokenHash,
  keyHash,
  _count,
  ...row
}: Row) {
  return {
    ...row,
    hasRegistrationToken: !!registrationTokenHash,
    hasKey: !!keyHash,
    openAlerts: _count.alerts,
  };
}

/** Vista de listado: sin la IP ni el estado reportado (solo van en la ficha). */
function toListView(row: Row) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { lastContactIp, lastReportedState, ...rest } = toView(row);
  return rest;
}

const ALERT_VIEW = {
  id: true,
  type: true,
  detail: true,
  createdAt: true,
  resolvedAt: true,
} satisfies Prisma.InstanceAlertSelect;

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
    return pageResult(rows.map(toListView), total, query);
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
      // Licencia automática (plan elegido o predeterminado) en la misma transacción.
      const license = await createAutomaticLicense(tx, {
        actor,
        meta,
        audit: this.audit,
        scope: 'INSTANCE',
        targetId: created.id,
        clientId: dto.clientId,
        planId: dto.planId,
      });
      return { created, license };
    });
    return {
      instance: toView(row.created),
      secret: token.secret,
      license: row.license,
    };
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

  /** Marca la rotación de clave: la instancia la ejecutará en su próximo latido (`rotate-key`). */
  async requestKeyRotation(
    actor: AuthContext,
    id: string,
    dto: { reason: string },
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockForKeyChange(tx, id);
      if (!current.keyHash) {
        throw new ConflictException('La instancia no tiene clave que rotar.');
      }
      if (current.keyRotationPending) {
        throw new ConflictException('La rotación de clave ya está marcada.');
      }
      await tx.instance.update({
        where: { id },
        data: { keyRotationPending: true, keyRotationRequestedAt: new Date() },
      });
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'instance.key_rotation_requested',
          entityType: 'Instance',
          entityId: id,
          after: { reason: dto.reason },
          ...meta,
        },
        tx,
      );
      return toView(
        await tx.instance.findUniqueOrThrow({ where: { id }, select: VIEW }),
      );
    });
  }

  /**
   * Revoca la clave al momento (borra la actual y la anterior), emite un token de registro nuevo y
   * lo devuelve una sola vez. No toca el estado ni los talleres. Sin clave (SaaS nueva o ya
   * revocada) solo emite el token.
   */
  async revokeKey(
    actor: AuthContext,
    id: string,
    dto: { reason: string; confirmName?: string },
    meta: RequestMeta,
  ) {
    const token = issueRegistrationToken();
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockForKeyChange(tx, id);
      if (current.type === 'SAAS' && dto.confirmName !== current.name) {
        throw new BadRequestException(
          'Para confirmar, escribe el nombre exacto de la instancia (confirmName).',
        );
      }
      await tx.instance.update({
        where: { id },
        data: {
          keyHash: null,
          previousKeyHash: null,
          previousKeyExpiresAt: null,
          keyRotationPending: false,
          keyRotationRequestedAt: null,
          registrationTokenHash: token.hash,
          registrationTokenExpiresAt: token.expiresAt,
        },
      });
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'instance.key_revoked',
          entityType: 'Instance',
          entityId: id,
          before: { hadKey: !!current.keyHash },
          after: { reason: dto.reason, expiresAt: token.expiresAt },
          ...meta,
        },
        tx,
      );
      return tx.instance.findUniqueOrThrow({ where: { id }, select: VIEW });
    });
    return {
      instance: toView(row),
      secret: token.secret,
      expiresAt: token.expiresAt,
    };
  }

  /** Bloquea la instancia y exige que esté registrada (ni DELETED ni PENDING_REGISTRATION). */
  private async lockForKeyChange(tx: Prisma.TransactionClient, id: string) {
    const [current] = await tx.$queryRaw<
      {
        name: string;
        type: string;
        status: string;
        keyHash: string | null;
        keyRotationPending: boolean;
      }[]
    >`SELECT "name", "type"::text AS "type", "status"::text AS "status", "keyHash",
             "keyRotationPending" FROM "Instance" WHERE "id" = ${id} FOR UPDATE`;
    if (!current) throw new NotFoundException('Instancia no encontrada.');
    if (current.status === 'DELETED') {
      throw new ConflictException('La instancia está dada de baja.');
    }
    if (current.status === 'PENDING_REGISTRATION') {
      throw new ConflictException(
        'La instancia aún no se ha registrado: regenera su token de registro.',
      );
    }
    return current;
  }

  async listAlerts(id: string, query: ListAlertsDto) {
    await this.assertExists(id);
    return this.prisma.instanceAlert.findMany({
      where: {
        instanceId: id,
        ...(query.open === undefined
          ? {}
          : { resolvedAt: query.open === 'true' ? null : { not: null } }),
      },
      select: ALERT_VIEW,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 200,
    });
  }

  async resolveAlert(
    actor: AuthContext,
    id: string,
    alertId: string,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const alert = await tx.instanceAlert.findFirst({
        where: { id: alertId, instanceId: id },
        select: ALERT_VIEW,
      });
      if (!alert) throw new NotFoundException('Alerta no encontrada.');
      const { count } = await tx.instanceAlert.updateMany({
        where: { id: alertId, instanceId: id, resolvedAt: null },
        data: { resolvedAt: new Date() },
      });
      if (count === 0) {
        throw new ConflictException('La alerta ya estaba resuelta.');
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'instance.alert_resolved',
          entityType: 'Instance',
          entityId: id,
          after: { alertId, type: alert.type },
          ...meta,
        },
        tx,
      );
      return tx.instanceAlert.findUniqueOrThrow({
        where: { id: alertId },
        select: ALERT_VIEW,
      });
    });
  }

  private async assertExists(id: string) {
    const found = await this.prisma.instance.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Instancia no encontrada.');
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
