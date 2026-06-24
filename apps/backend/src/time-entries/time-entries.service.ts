import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { StartOwnEntryDto } from './dto/start-own-entry.dto';
import { AdminCreateEntryDto } from './dto/admin-create-entry.dto';
import { UpdateEntryDto } from './dto/update-entry.dto';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';

const ENTRY_INCLUDE = {
  user: { select: { id: true, email: true, role: true } },
  workOrder: {
    select: {
      id: true,
      internalNumber: true,
      vehicle: { select: { plate: true, brand: true, model: true } },
      customer: { select: { name: true } },
    },
  },
  workOrderService: { select: { id: true, name: true } },
} as const;

const MANAGEMENT_ROLES: Role[] = [
  Role.RECEPTIONIST,
  Role.ADMINISTRATION,
  Role.ADMIN,
  Role.SUPERADMIN,
];

const CAN_CLOCK_IN_ROLES: Role[] = [Role.MECHANIC, Role.ADMIN, Role.SUPERADMIN];

@Injectable()
export class TimeEntriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workOrderTimeMetrics: WorkOrderTimeMetricsService,
  ) {}

  async list(
    tenantId: string,
    currentUserId: string,
    currentRole: Role,
    query: {
      workOrderId?: string;
      workOrderServiceId?: string;
      userId?: string;
      active?: string;
    },
  ) {
    const where: Record<string, unknown> = { tenantId };

    if (currentRole === Role.MECHANIC) {
      where.userId = currentUserId;
    } else if (query.userId) {
      where.userId = query.userId;
    }

    if (query.workOrderId) {
      where.workOrderId = query.workOrderId;
    }

    if (query.workOrderServiceId) {
      where.workOrderServiceId = query.workOrderServiceId;
    }

    if (query.active === 'true') {
      where.finishedAt = null;
    }

    return this.prisma.timeEntry.findMany({
      where,
      include: ENTRY_INCLUDE,
      orderBy: { startedAt: 'desc' },
      take: 200,
    });
  }

  async startOwn(tenantId: string, userId: string, dto: StartOwnEntryDto) {
    if (!dto.workOrderServiceId) {
      throw new BadRequestException('workOrderServiceId is required');
    }

    const createdAt = new Date();

    return this.prisma.$transaction(async (tx) => {
      await this.ensureWorkOrderExists(tenantId, dto.workOrderId, tx);
      await this.ensureServiceBelongsToWorkOrder(
        tenantId,
        dto.workOrderId,
        dto.workOrderServiceId,
        tx,
      );

      const stoppedEntry = await this.autoStopRunning(tenantId, userId, tx, createdAt);

      const entry = await tx.timeEntry.create({
        data: {
          tenantId,
          workOrderId: dto.workOrderId,
          userId,
          workOrderServiceId: dto.workOrderServiceId,
          startedAt: createdAt,
          notes: dto.notes ?? null,
        },
        include: ENTRY_INCLUDE,
      });

      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        dto.workOrderId,
        tx,
        createdAt,
      );

      if (stoppedEntry && stoppedEntry.workOrderId !== dto.workOrderId) {
        await this.workOrderTimeMetrics.recalculateForWorkOrder(
          tenantId,
          stoppedEntry.workOrderId,
          tx,
          createdAt,
        );
      }

      return entry;
    });
  }

  async stopEntry(
    tenantId: string,
    entryId: string,
    currentUserId: string,
    currentRole: Role,
  ) {
    const entry = await this.prisma.timeEntry.findFirst({
      where: TenantPrisma.where(tenantId, { id: entryId }),
    });
    if (!entry) throw new NotFoundException('Time entry not found');

    const isOwner = entry.userId === currentUserId;
    const isManager = MANAGEMENT_ROLES.includes(currentRole);
    if (!isOwner && !isManager) {
      throw new ForbiddenException('Not allowed to stop this entry');
    }

    if (entry.finishedAt) {
      throw new BadRequestException('Entry already stopped');
    }

    const stoppedAt = new Date();

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.timeEntry.update({
        where: { id: entryId },
        data: { finishedAt: stoppedAt },
        include: ENTRY_INCLUDE,
      });

      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        entry.workOrderId,
        tx,
        stoppedAt,
      );

      return updated;
    });
  }

  async adminCreate(
    tenantId: string,
    actorRole: Role,
    dto: AdminCreateEntryDto,
  ) {
    if (!MANAGEMENT_ROLES.includes(actorRole)) {
      throw new ForbiddenException('Not allowed to create entries for others');
    }

    if (!dto.workOrderServiceId) {
      throw new BadRequestException('workOrderServiceId is required');
    }

    const startedAt = new Date(dto.startedAt);
    const finishedAt = dto.finishedAt ? new Date(dto.finishedAt) : null;

    if (finishedAt && finishedAt <= startedAt) {
      throw new BadRequestException('finishedAt must be after startedAt');
    }

    return this.prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findFirst({
        where: TenantPrisma.where(tenantId, { id: dto.userId }),
        select: { id: true },
      });
      if (!targetUser) throw new NotFoundException('User not found');

      await this.ensureWorkOrderExists(tenantId, dto.workOrderId, tx);
      await this.ensureServiceBelongsToWorkOrder(
        tenantId,
        dto.workOrderId,
        dto.workOrderServiceId,
        tx,
      );

      const stoppedEntry = !finishedAt
        ? await this.autoStopRunning(tenantId, dto.userId, tx, startedAt)
        : null;

      const entry = await tx.timeEntry.create({
        data: {
          tenantId,
          workOrderId: dto.workOrderId,
          userId: dto.userId,
          workOrderServiceId: dto.workOrderServiceId,
          startedAt,
          finishedAt,
          notes: dto.notes ?? null,
        },
        include: ENTRY_INCLUDE,
      });

      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        dto.workOrderId,
        tx,
        finishedAt ?? startedAt,
      );

      if (stoppedEntry && stoppedEntry.workOrderId !== dto.workOrderId) {
        await this.workOrderTimeMetrics.recalculateForWorkOrder(
          tenantId,
          stoppedEntry.workOrderId,
          tx,
          startedAt,
        );
      }

      return entry;
    });
  }

  async adminUpdate(
    tenantId: string,
    entryId: string,
    actorRole: Role,
    dto: UpdateEntryDto,
  ) {
    if (!MANAGEMENT_ROLES.includes(actorRole)) {
      throw new ForbiddenException('Not allowed to update entries');
    }

    const entry = await this.prisma.timeEntry.findFirst({
      where: TenantPrisma.where(tenantId, { id: entryId }),
    });
    if (!entry) throw new NotFoundException('Time entry not found');

    const startedAt = dto.startedAt ? new Date(dto.startedAt) : entry.startedAt;
    const finishedAt =
      dto.finishedAt === null
        ? null
        : dto.finishedAt
          ? new Date(dto.finishedAt)
          : entry.finishedAt;

    if (finishedAt && finishedAt <= startedAt) {
      throw new BadRequestException('finishedAt must be after startedAt');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.workOrderServiceId !== undefined && dto.workOrderServiceId !== null) {
        await this.ensureServiceBelongsToWorkOrder(
          tenantId,
          entry.workOrderId,
          dto.workOrderServiceId,
          tx,
        );
      }

      const updated = await tx.timeEntry.update({
        where: { id: entryId },
        data: {
          workOrderServiceId:
            dto.workOrderServiceId !== undefined
              ? dto.workOrderServiceId
              : entry.workOrderServiceId,
          startedAt,
          finishedAt,
          notes: dto.notes !== undefined ? dto.notes : entry.notes,
        },
        include: ENTRY_INCLUDE,
      });

      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        entry.workOrderId,
        tx,
        finishedAt ?? startedAt,
      );

      return updated;
    });
  }

  async adminDelete(tenantId: string, entryId: string, actorRole: Role) {
    if (!MANAGEMENT_ROLES.includes(actorRole)) {
      throw new ForbiddenException('Not allowed to delete entries');
    }

    const entry = await this.prisma.timeEntry.findFirst({
      where: TenantPrisma.where(tenantId, { id: entryId }),
    });
    if (!entry) throw new NotFoundException('Time entry not found');

    return this.prisma.$transaction(async (tx) => {
      await tx.timeEntry.delete({ where: { id: entryId } });
      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        entry.workOrderId,
        tx,
      );
      return { id: entryId };
    });
  }

  private async autoStopRunning(
    tenantId: string,
    userId: string,
    tx: Prisma.TransactionClient,
    stoppedAt = new Date(),
  ) {
    const running = await tx.timeEntry.findFirst({
      where: TenantPrisma.where(tenantId, { userId, finishedAt: null }),
      select: { id: true, workOrderId: true },
    });
    if (running) {
      await tx.timeEntry.update({
        where: { id: running.id },
        data: { finishedAt: stoppedAt },
      });
    }
    return running;
  }

  private async ensureWorkOrderExists(
    tenantId: string,
    workOrderId: string,
    tx: Prisma.TransactionClient,
  ) {
    const workOrder = await tx.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true },
    });
    if (!workOrder) throw new NotFoundException('Work order not found');
  }

  private async ensureServiceBelongsToWorkOrder(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    tx: Prisma.TransactionClient,
  ) {
    const service = await tx.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: serviceId,
        workOrderId,
      }),
      select: { id: true },
    });
    if (!service) throw new NotFoundException('Work order service not found');
  }
}
