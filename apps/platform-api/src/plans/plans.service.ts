import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthContext } from '../common/auth-context';
import { RequestMeta } from '../common/http/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePlanDto, UpdatePlanDto } from './dto/plan.dto';

const VIEW = {
  id: true,
  code: true,
  name: true,
  features: true,
  maxUsers: true,
  maxTenants: true,
  active: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { licenses: true } },
} satisfies Prisma.PlanSelect;

type Row = Prisma.PlanGetPayload<{ select: typeof VIEW }>;

export function toPlanView({ _count, ...row }: Row) {
  return { ...row, licenseCount: _count.licenses };
}

/** Lo que se guarda en la auditoría de un plan (antes/después). */
function snapshot(row: Row) {
  return {
    code: row.code,
    name: row.name,
    features: row.features,
    // El sanitizador de auditoría descarta los null: un límite quitado debe dejar rastro.
    maxUsers: row.maxUsers ?? 'unlimited',
    maxTenants: row.maxTenants ?? 'unlimited',
    active: row.active,
    isDefault: row.isDefault,
  };
}

const sameList = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const rows = await this.prisma.plan.findMany({
      select: VIEW,
      orderBy: [{ active: 'desc' }, { code: 'asc' }],
    });
    return rows.map(toPlanView);
  }

  async get(id: string) {
    const row = await this.prisma.plan.findUnique({
      where: { id },
      select: VIEW,
    });
    if (!row) throw new NotFoundException('Plan no encontrado.');
    return toPlanView(row);
  }

  async create(actor: AuthContext, dto: CreatePlanDto, meta: RequestMeta) {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        if (dto.isDefault) await this.clearDefault(tx, actor, meta, null);
        const created = await tx.plan.create({
          data: {
            code: dto.code,
            name: dto.name,
            features: dto.features,
            maxUsers: dto.maxUsers ?? null,
            maxTenants: dto.maxTenants ?? null,
            isDefault: dto.isDefault === true,
          },
          select: VIEW,
        });
        await this.audit.record(
          {
            actorId: actor.user.id,
            action: 'plan.created',
            entityType: 'Plan',
            entityId: created.id,
            after: snapshot(created),
            ...meta,
          },
          tx,
        );
        return created;
      });
      return toPlanView(row);
    } catch (error) {
      throw this.mapUnique(error);
    }
  }

  async update(
    actor: AuthContext,
    id: string,
    dto: UpdatePlanDto,
    meta: RequestMeta,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await this.lock(tx, id, dto.isDefault === true);
        if (!current.active) {
          throw new ConflictException(
            'El plan está desactivado: reactívalo antes de editarlo.',
          );
        }
        const data: Prisma.PlanUpdateInput = {};
        if (dto.name !== undefined && dto.name !== current.name) {
          data.name = dto.name;
        }
        if (
          dto.features !== undefined &&
          !sameList(dto.features, current.features)
        ) {
          data.features = [...dto.features];
        }
        if (dto.maxUsers !== undefined && dto.maxUsers !== current.maxUsers) {
          data.maxUsers = dto.maxUsers;
        }
        if (
          dto.maxTenants !== undefined &&
          dto.maxTenants !== current.maxTenants
        ) {
          data.maxTenants = dto.maxTenants;
        }
        if (
          dto.isDefault !== undefined &&
          dto.isDefault !== current.isDefault
        ) {
          data.isDefault = dto.isDefault;
        }
        if (Object.keys(data).length === 0) return toPlanView(current);

        if (data.isDefault === true) {
          await this.clearDefault(tx, actor, meta, id);
        }
        const updated = await tx.plan.update({
          where: { id },
          data,
          select: VIEW,
        });
        await this.audit.record(
          {
            actorId: actor.user.id,
            action: 'plan.updated',
            entityType: 'Plan',
            entityId: id,
            before: snapshot(current),
            after: snapshot(updated),
            ...meta,
          },
          tx,
        );
        return toPlanView(updated);
      });
    } catch (error) {
      throw this.mapUnique(error);
    }
  }

  deactivate(actor: AuthContext, id: string, meta: RequestMeta) {
    return this.setActive(actor, id, false, meta);
  }

  reactivate(actor: AuthContext, id: string, meta: RequestMeta) {
    return this.setActive(actor, id, true, meta);
  }

  /** Un plan desactivado queda congelado: sus licencias siguen, pero no admite altas ni cambios. */
  private async setActive(
    actor: AuthContext,
    id: string,
    active: boolean,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lock(tx, id);
      if (current.active === active) {
        throw new ConflictException(
          active ? 'El plan ya está activo.' : 'El plan ya está desactivado.',
        );
      }
      if (!active && current.isDefault) {
        throw new ConflictException(
          'El plan predeterminado no se puede desactivar: quítale antes la marca de predeterminado.',
        );
      }
      const updated = await tx.plan.update({
        where: { id },
        data: { active },
        select: VIEW,
      });
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: active ? 'plan.reactivated' : 'plan.deactivated',
          entityType: 'Plan',
          entityId: id,
          before: snapshot(current),
          after: snapshot(updated),
          ...meta,
        },
        tx,
      );
      return toPlanView(updated);
    });
  }

  /**
   * Bloquea la fila del plan (FOR UPDATE) y la devuelve; 404 si no existe. Con `withDefault`
   * bloquea también al predeterminado actual, los dos en UNA consulta ordenada por id (el mismo
   * orden que usan las altas de licencia), y repite una vez si el predeterminado cambió entre
   * leerlo y bloquearlo.
   */
  private async lock(
    tx: Prisma.TransactionClient,
    id: string,
    withDefault = false,
  ) {
    for (let attempt = 0; ; attempt++) {
      const previous = withDefault ? await this.otherDefaultId(tx, id) : null;
      const ids = previous ? [id, previous] : [id];
      await tx.$queryRaw`SELECT "id" FROM "Plan" WHERE "id" = ANY(${ids}::text[]) ORDER BY "id" FOR UPDATE`;
      if (!withDefault || (await this.otherDefaultId(tx, id)) === previous) {
        break;
      }
      if (attempt >= 1) {
        throw new ConflictException(
          'El plan predeterminado cambió mientras tanto. Recarga e inténtalo de nuevo.',
        );
      }
    }
    const row = await tx.plan.findUnique({ where: { id }, select: VIEW });
    if (!row) throw new NotFoundException('Plan no encontrado.');
    return row;
  }

  private async otherDefaultId(tx: Prisma.TransactionClient, exceptId: string) {
    const row = await tx.plan.findFirst({
      where: { isDefault: true, id: { not: exceptId } },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  /** Quita la marca de predeterminado al plan que la tenga (distinto de `exceptId`), con su auditoría. */
  private async clearDefault(
    tx: Prisma.TransactionClient,
    actor: AuthContext,
    meta: RequestMeta,
    exceptId: string | null,
  ) {
    // En PATCH ya está bloqueado junto al plan editado (`lock`); en el alta se bloquea aquí.
    let previous: Row | null = null;
    for (let attempt = 0; attempt < 2 && !previous; attempt++) {
      const found = await tx.plan.findFirst({
        where: {
          isDefault: true,
          ...(exceptId ? { id: { not: exceptId } } : {}),
        },
        select: { id: true },
      });
      if (!found) return;
      await tx.$queryRaw`SELECT "id" FROM "Plan" WHERE "id" = ${found.id} FOR UPDATE`;
      const row = await tx.plan.findUnique({
        where: { id: found.id },
        select: VIEW,
      });
      if (row?.isDefault) previous = row;
    }
    if (!previous) {
      throw new ConflictException(
        'El plan predeterminado cambió mientras tanto. Recarga e inténtalo de nuevo.',
      );
    }
    const updated = await tx.plan.update({
      where: { id: previous.id },
      data: { isDefault: false },
      select: VIEW,
    });
    await this.audit.record(
      {
        actorId: actor.user.id,
        action: 'plan.updated',
        entityType: 'Plan',
        entityId: previous.id,
        before: snapshot(previous),
        after: snapshot(updated),
        ...meta,
      },
      tx,
    );
  }

  private mapUnique(error: unknown) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return new ConflictException(
        String(error.meta?.target ?? '').includes('code')
          ? 'Ya existe un plan con ese código.'
          : 'Otro cambio simultáneo dejó otro plan como predeterminado. Recarga e inténtalo de nuevo.',
      );
    }
    return error;
  }
}
