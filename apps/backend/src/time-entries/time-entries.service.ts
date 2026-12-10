import { temporaryVehicleLabel } from '../common/utils/temporary-vehicle.util';
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import {
  Prisma,
  Role,
  WorkOrderServiceLaborStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { StartOwnEntryDto } from './dto/start-own-entry.dto';
import { AdminCreateEntryDto } from './dto/admin-create-entry.dto';
import { UpdateEntryDto } from './dto/update-entry.dto';
import { TimeEntryHistoryQueryDto } from './dto/time-entry-history-query.dto';
import { WorkSlotsService } from '../work-slots/work-slots.service';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import { assertWorkOrderEditable } from '../work-orders/lib/work-order-edit-guard';

const ENTRY_INCLUDE = {
  user: { select: { id: true, email: true, displayName: true, role: true } },
  workOrder: {
    select: {
      id: true,
      internalNumber: true,
      vehicleId: true,
      vehiclePlateText: true,
      vehicleBrandText: true,
      vehicleModelText: true,
      vehicle: { select: { plate: true, brand: true, model: true } },
      customer: { select: { name: true } },
    },
  },
  workOrderService: { select: { id: true, name: true } },
  workOrderServiceLabor: {
    select: { id: true, serviceId: true, name: true, status: true },
  },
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
    private readonly workSlots: WorkSlotsService,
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

  async history(
    tenantId: string,
    currentUserId: string,
    currentRole: Role,
    query: TimeEntryHistoryQueryDto,
  ) {
    const { from, to } = this.resolveHistoryRange(query);
    const canManage = MANAGEMENT_ROLES.includes(currentRole);
    const effectiveUserId = canManage ? query.userId : currentUserId;

    const where: Prisma.TimeEntryWhereInput = {
      tenantId,
      startedAt: { gte: from, lt: to },
      finishedAt: { not: null },
      ...(effectiveUserId ? { userId: effectiveUserId } : {}),
      ...(query.workOrderId ? { workOrderId: query.workOrderId } : {}),
      ...(query.vehicleId
        ? {
            workOrder: {
              is: { tenantId, vehicleId: query.vehicleId },
            },
          }
        : {}),
    };

    const availableWorkOrdersWhere: Prisma.TimeEntryWhereInput = {
      tenantId,
      startedAt: { gte: from, lt: to },
      finishedAt: { not: null },
      ...(canManage ? {} : { userId: currentUserId }),
    };

    const [rawEntries, mechanics, availableWorkOrderEntries] =
      await Promise.all([
        this.prisma.timeEntry.findMany({
          where,
          include: ENTRY_INCLUDE,
          orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
        }),
        this.prisma.user.findMany({
          where: {
            tenantId,
            OR: [
              { role: { in: CAN_CLOCK_IN_ROLES } },
              { timeEntries: { some: { tenantId } } },
            ],
            ...(canManage ? {} : { id: currentUserId }),
          },
          select: {
            id: true,
            email: true,
            displayName: true,
            role: true,
          },
          orderBy: [{ displayName: 'asc' }, { email: 'asc' }],
        }),
        this.prisma.timeEntry.findMany({
          where: availableWorkOrdersWhere,
          select: {
            workOrderId: true,
            workOrder: {
              select: {
                internalNumber: true,
                vehiclePlateText: true,
                vehicleBrandText: true,
                vehicleModelText: true,
                vehicle: {
                  select: { plate: true, brand: true, model: true },
                },
              },
            },
          },
          distinct: ['workOrderId'],
          orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
        }),
      ]);

    const entries = rawEntries.map((entry) => ({
      ...entry,
      durationSeconds: this.durationSeconds(entry.startedAt, entry.finishedAt),
    }));

    const totalsByMechanic = Array.from(
      entries.reduce((totals, entry) => {
        const current = totals.get(entry.userId);
        totals.set(entry.userId, {
          userId: entry.userId,
          displayName: entry.user.displayName,
          email: entry.user.email,
          totalSeconds: (current?.totalSeconds ?? 0) + entry.durationSeconds,
        });
        return totals;
      }, new Map<string, { userId: string; displayName: string | null; email: string; totalSeconds: number }>()),
    ).map(([, total]) => total);

    const totalsByWorkOrder = Array.from(
      entries.reduce((totals, entry) => {
        const current = totals.get(entry.workOrderId);
        totals.set(entry.workOrderId, {
          workOrderId: entry.workOrderId,
          internalNumber: entry.workOrder.internalNumber,
          vehicleLabel: this.getVehicleLabel(entry.workOrder),
          totalSeconds: (current?.totalSeconds ?? 0) + entry.durationSeconds,
        });
        return totals;
      }, new Map<string, { workOrderId: string; internalNumber: string; vehicleLabel: string; totalSeconds: number }>()),
    ).map(([, total]) => total);

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      entries,
      totalSeconds: entries.reduce(
        (total, entry) => total + entry.durationSeconds,
        0,
      ),
      totalsByMechanic,
      totalsByWorkOrder,
      mechanics,
      availableWorkOrders: availableWorkOrderEntries.map((entry) => ({
        workOrderId: entry.workOrderId,
        internalNumber: entry.workOrder.internalNumber,
        vehicleLabel: this.getVehicleLabel(entry.workOrder),
      })),
      filters: {
        workOrderId: query.workOrderId ?? null,
        vehicleId: query.vehicleId ?? null,
        userId: effectiveUserId ?? null,
      },
    };
  }

  private resolveHistoryRange(query: TimeEntryHistoryQueryDto) {
    const from = new Date(query.from);
    const to = new Date(query.to);
    const durationMs = to.getTime() - from.getTime();

    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      durationMs <= 0 ||
      durationMs > 26 * 60 * 60 * 1000
    ) {
      throw new BadRequestException('Invalid daily history range');
    }

    return { from, to };
  }

  private durationSeconds(startedAt: Date, finishedAt: Date | null) {
    if (!finishedAt) return 0;
    return Math.max(
      0,
      Math.floor((finishedAt.getTime() - startedAt.getTime()) / 1000),
    );
  }

  private getVehicleLabel(workOrder: {
    vehiclePlateText: string | null;
    vehicleBrandText?: string | null;
    vehicleModelText?: string | null;
    vehicle: {
      plate: string;
      brand: string | null;
      model: string | null;
    } | null;
  }) {
    const plate =
      workOrder.vehicle?.plate ?? workOrder.vehiclePlateText ?? 'Sin matrícula';
    const model = workOrder.vehicle
      ? [workOrder.vehicle.brand, workOrder.vehicle.model]
          .filter(Boolean)
          .join(' ')
      : temporaryVehicleLabel(
          workOrder.vehicleBrandText,
          workOrder.vehicleModelText,
        );
    return model ? `${plate} · ${model}` : plate;
  }

  async startOwn(
    tenantId: string,
    userId: string,
    dto: StartOwnEntryDto,
    actorRole: Role = Role.ADMIN,
  ) {
    if (!dto.workOrderServiceId) {
      throw new BadRequestException('workOrderServiceId is required');
    }

    const createdAt = new Date();

    return this.prisma.$transaction(async (tx) => {
      await assertWorkOrderEditable(tx, tenantId, dto.workOrderId);
      await this.ensureServiceBelongsToWorkOrder(
        tenantId,
        dto.workOrderId,
        dto.workOrderServiceId,
        tx,
      );
      if (dto.workOrderServiceLaborId) {
        const labor = await this.ensureLaborBelongsToServiceAndWorkOrder(
          tenantId,
          dto.workOrderId,
          dto.workOrderServiceId,
          dto.workOrderServiceLaborId,
          tx,
        );
        if (actorRole === Role.MECHANIC && labor.mechanicId !== userId) {
          throw new ForbiddenException(
            'Mechanic may only start an assigned labor',
          );
        }
        if (
          labor.status === WorkOrderServiceLaborStatus.DONE ||
          labor.status === WorkOrderServiceLaborStatus.CANCELLED
        ) {
          throw new ConflictException('Closed labor cannot be started');
        }
        if (labor.workOrder.status === WorkOrderStatus.WAITING_PARTS) {
          throw new ConflictException(
            'Labor is blocked while waiting for parts',
          );
        }
      }

      const stoppedEntry = await this.autoStopRunning(
        tenantId,
        userId,
        tx,
        createdAt,
      );

      const entry = await tx.timeEntry.create({
        data: {
          tenantId,
          workOrderId: dto.workOrderId,
          userId,
          workOrderServiceId: dto.workOrderServiceId,
          workOrderServiceLaborId: dto.workOrderServiceLaborId ?? null,
          startedAt: createdAt,
          notes: dto.notes ?? null,
        },
        include: ENTRY_INCLUDE,
      });

      if (dto.workOrderServiceLaborId) {
        await tx.workOrderServiceLabor.updateMany({
          where: TenantPrisma.where(tenantId, {
            id: dto.workOrderServiceLaborId,
            workOrderId: dto.workOrderId,
            serviceId: dto.workOrderServiceId,
          }),
          data: { status: WorkOrderServiceLaborStatus.IN_PROGRESS },
        });
      }

      // La agenda y el estado de la OT reflejan que se está trabajando.
      await this.workSlots.onTimerStarted(
        tx,
        tenantId,
        dto.workOrderId,
        userId,
        entry.id,
        createdAt,
      );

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
      await assertWorkOrderEditable(tx, tenantId, entry.workOrderId);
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

      await assertWorkOrderEditable(tx, tenantId, dto.workOrderId);
      await this.ensureServiceBelongsToWorkOrder(
        tenantId,
        dto.workOrderId,
        dto.workOrderServiceId,
        tx,
      );
      if (dto.workOrderServiceLaborId) {
        await this.ensureLaborBelongsToServiceAndWorkOrder(
          tenantId,
          dto.workOrderId,
          dto.workOrderServiceId,
          dto.workOrderServiceLaborId,
          tx,
        );
      }

      const stoppedEntry = !finishedAt
        ? await this.autoStopRunning(tenantId, dto.userId, tx, startedAt)
        : null;

      const entry = await tx.timeEntry.create({
        data: {
          tenantId,
          workOrderId: dto.workOrderId,
          userId: dto.userId,
          workOrderServiceId: dto.workOrderServiceId,
          workOrderServiceLaborId: dto.workOrderServiceLaborId ?? null,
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
    await assertWorkOrderEditable(this.prisma, tenantId, entry.workOrderId);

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
      const nextServiceId =
        dto.workOrderServiceId !== undefined
          ? dto.workOrderServiceId
          : entry.workOrderServiceId;
      const nextLaborId =
        dto.workOrderServiceLaborId !== undefined
          ? dto.workOrderServiceLaborId
          : entry.workOrderServiceLaborId;

      if (nextServiceId) {
        await this.ensureServiceBelongsToWorkOrder(
          tenantId,
          entry.workOrderId,
          nextServiceId,
          tx,
        );
      }
      if (nextLaborId) {
        if (!nextServiceId) {
          throw new BadRequestException(
            'workOrderServiceId is required when assigning a labor',
          );
        }
        await this.ensureLaborBelongsToServiceAndWorkOrder(
          tenantId,
          entry.workOrderId,
          nextServiceId,
          nextLaborId,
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
          workOrderServiceLaborId:
            dto.workOrderServiceLaborId !== undefined
              ? dto.workOrderServiceLaborId
              : entry.workOrderServiceLaborId,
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
    await assertWorkOrderEditable(this.prisma, tenantId, entry.workOrderId);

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

  private async ensureLaborBelongsToServiceAndWorkOrder(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    laborId: string,
    tx: Prisma.TransactionClient,
  ) {
    const labor = await tx.workOrderServiceLabor.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: laborId,
        workOrderId,
        serviceId,
      }),
      select: {
        id: true,
        mechanicId: true,
        status: true,
        workOrder: { select: { status: true } },
      },
    });
    if (!labor)
      throw new NotFoundException('Work order service labor not found');
    return labor;
  }
}

export type TimeEntryHistoryResult = Awaited<
  ReturnType<TimeEntriesService['history']>
>;
