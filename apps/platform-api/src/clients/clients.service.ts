import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthContext } from '../common/auth-context';
import { pageArgs, pageResult } from '../common/dto/pagination.dto';
import { RequestMeta } from '../common/http/request-meta';
import { assertTransition } from '../lifecycle/transitions';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateClientDto,
  ListClientsDto,
  UpdateClientDto,
} from './dto/client.dto';
import { normalizeTaxId } from './lib/lock-client';

const VIEW = {
  id: true,
  name: true,
  taxId: true,
  contactName: true,
  contactEmail: true,
  contactPhone: true,
  notes: true,
  status: true,
  statusReason: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ClientSelect;

const EDITABLE = [
  'name',
  'taxId',
  'contactName',
  'contactEmail',
  'contactPhone',
  'notes',
] as const;

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListClientsDto) {
    const where: Prisma.ClientWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { taxId: { contains: query.search, mode: 'insensitive' } },
              { contactName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.client.count({ where }),
      this.prisma.client.findMany({
        where,
        select: VIEW,
        orderBy: [{ status: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
    ]);
    return pageResult(items, total, query);
  }

  /** Ficha con resúmenes de sus instancias y talleres. */
  async get(id: string) {
    const client = await this.prisma.client.findUnique({
      where: { id },
      select: {
        ...VIEW,
        instances: {
          select: { id: true, name: true, type: true, status: true },
          orderBy: { createdAt: 'asc' },
        },
        tenants: {
          select: {
            id: true,
            instanceId: true,
            name: true,
            status: true,
            instance: { select: { name: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado.');
    return client;
  }

  async create(actor: AuthContext, dto: CreateClientDto, meta: RequestMeta) {
    const data = {
      name: dto.name,
      taxId: normalizeTaxId(dto.taxId),
      contactName: dto.contactName ?? null,
      contactEmail: dto.contactEmail ?? null,
      contactPhone: dto.contactPhone ?? null,
      notes: dto.notes ?? null,
    };
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.client.create({ data, select: VIEW });
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'client.created',
          entityType: 'Client',
          entityId: row.id,
          after: data,
          ...meta,
        },
        tx,
      );
      return row;
    });
    return {
      ...created,
      duplicateTaxId: await this.hasDuplicateTaxId(created.id, created.taxId),
    };
  }

  async update(
    actor: AuthContext,
    id: string,
    dto: UpdateClientDto,
    meta: RequestMeta,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.client.findUnique({
        where: { id },
        select: VIEW,
      });
      if (!current) throw new NotFoundException('Cliente no encontrado.');
      if (current.status === 'DELETED') {
        throw new ConflictException('El cliente está dado de baja.');
      }
      const data: Prisma.ClientUpdateManyMutationInput = {};
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      for (const field of EDITABLE) {
        if (dto[field] === undefined) continue;
        const value =
          field === 'taxId' ? normalizeTaxId(dto.taxId) : (dto[field] ?? null);
        if (value === current[field]) continue;
        (data as Record<string, unknown>)[field] = value;
        before[field] = current[field];
        after[field] = value;
      }
      if (Object.keys(data).length === 0) return current;
      const { count } = await tx.client.updateMany({
        where: { id, status: 'ACTIVE' },
        data,
      });
      if (count === 0) {
        throw new ConflictException('El cliente está dado de baja.');
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'client.updated',
          entityType: 'Client',
          entityId: id,
          before,
          after,
          ...meta,
        },
        tx,
      );
      return tx.client.findUniqueOrThrow({ where: { id }, select: VIEW });
    });
    return {
      ...updated,
      duplicateTaxId: await this.hasDuplicateTaxId(id, updated.taxId),
    };
  }

  /** Baja lógica. Se bloquea (409) mientras queden instancias o talleres sin dar de baja (D-054). */
  async remove(
    actor: AuthContext,
    id: string,
    reason: string,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { status: string }[]
      >`SELECT "status"::text AS "status" FROM "Client" WHERE "id" = ${id} FOR UPDATE`;
      const current = rows[0];
      if (!current) throw new NotFoundException('Cliente no encontrado.');
      assertTransition('client', current.status, 'DELETED');
      const [instances, tenants] = await Promise.all([
        tx.instance.count({
          where: { clientId: id, status: { not: 'DELETED' } },
        }),
        tx.managedTenant.count({
          where: { clientId: id, status: { not: 'DELETED' } },
        }),
      ]);
      if (instances > 0 || tenants > 0) {
        throw new ConflictException({
          statusCode: 409,
          message: `No se puede dar de baja el cliente: tiene ${instances} instancia(s) y ${tenants} taller(es) sin dar de baja.`,
          pending: { instances, tenants },
        });
      }
      const { count } = await tx.client.updateMany({
        where: { id, status: 'ACTIVE' },
        data: {
          status: 'DELETED',
          deletedAt: new Date(),
          statusReason: reason,
        },
      });
      if (count === 0) {
        throw new ConflictException('El cliente ya está dado de baja.');
      }
      await this.audit.record(
        {
          actorId: actor.user.id,
          action: 'client.deleted',
          entityType: 'Client',
          entityId: id,
          before: { status: current.status },
          after: { status: 'DELETED', reason },
          ...meta,
        },
        tx,
      );
      return tx.client.findUniqueOrThrow({ where: { id }, select: VIEW });
    });
  }

  private async hasDuplicateTaxId(id: string, taxId: string | null) {
    if (!taxId) return false;
    const others = await this.prisma.client.count({
      where: { taxId, id: { not: id }, status: 'ACTIVE' },
    });
    return others > 0;
  }
}
