import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  Role,
  StagingKitStatus,
  WorkOrderServiceLaborStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { WorkOrderTimeMetricsService } from '../work-orders/work-order-time-metrics.service';
import {
  AssignStagingSlotDto,
  CreateStagingSlotDto,
  StagingPickupNoteDto,
  UpdateStagingAssignmentDto,
  UpdateStagingSlotDto,
  UpdateWorkshopPlanDto,
} from './dto/workshop-board.dto';
import { parseDateOnly, utcRangeForLocalDate } from './lib/workshop-board-date';

const OPEN_LABOR_STATUSES: WorkOrderServiceLaborStatus[] = [
  WorkOrderServiceLaborStatus.PENDING,
  WorkOrderServiceLaborStatus.IN_PROGRESS,
];
const CLOSED_WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.DONE,
  WorkOrderStatus.CANCELLED,
];
const ASSIGNABLE_ROLES: Role[] = [Role.SUPERADMIN, Role.ADMIN, Role.MECHANIC];
const MANAGER_ROLES: Role[] = [
  Role.SUPERADMIN,
  Role.ADMIN,
  Role.ADMINISTRATION,
];

const BOARD_LABOR_INCLUDE: Prisma.WorkOrderServiceLaborInclude = {
  mechanic: {
    select: { id: true, email: true, displayName: true, role: true },
  },
  service: { select: { id: true, name: true } },
  timeEntries: {
    where: { finishedAt: null },
    select: { id: true, userId: true, startedAt: true },
    orderBy: { startedAt: 'desc' },
  },
  workOrder: {
    select: {
      id: true,
      internalNumber: true,
      status: true,
      priority: true,
      vehiclePlateText: true,
      vehicle: { select: { id: true, plate: true, brand: true, model: true } },
      workOrderServiceLabors: {
        select: { id: true, status: true },
      },
      workOrderParts: {
        select: {
          id: true,
          nameSnapshot: true,
          referenceSnapshot: true,
          quantity: true,
        },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      },
      stagingAssignments: {
        where: { releasedAt: null },
        take: 1,
        select: {
          id: true,
          kitStatus: true,
          needsReview: true,
          pickupNote: true,
          stagingSlot: { select: { id: true, code: true } },
        },
      },
    },
  },
};

@Injectable()
export class WorkshopBoardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workOrderTimeMetrics: WorkOrderTimeMetricsService,
  ) {}

  async getBoard(tenantId: string, dateValue: string) {
    const date = parseDateOnly(dateValue);
    const timeZone = await this.getTenantTimeZone(tenantId);
    const completedRange = utcRangeForLocalDate(dateValue, timeZone);

    const [day, mechanics, plannedLabors, completedLabors] = await Promise.all([
      this.prisma.workshopBoardDay.findUnique({
        where: { tenantId_date: { tenantId, date } },
        select: { revision: true },
      }),
      this.prisma.user.findMany({
        where: { tenantId, role: { in: ASSIGNABLE_ROLES } },
        select: { id: true, email: true, displayName: true, role: true },
        orderBy: [{ displayName: 'asc' }, { email: 'asc' }],
      }),
      this.prisma.workOrderServiceLabor.findMany({
        where: TenantPrisma.where(tenantId, {
          status: { in: OPEN_LABOR_STATUSES },
          mechanicId: { not: null },
          plannedDate: { lte: date },
          workOrder: {
            is: {
              tenantId,
              invoicedAt: null,
              status: { notIn: CLOSED_WORK_ORDER_STATUSES },
            },
          },
        }),
        include: BOARD_LABOR_INCLUDE,
        orderBy: [
          { plannedDate: 'asc' },
          { plannedPosition: 'asc' },
          { createdAt: 'asc' },
        ],
      }),
      this.prisma.workOrderServiceLabor.findMany({
        where: TenantPrisma.where(tenantId, {
          status: WorkOrderServiceLaborStatus.DONE,
          completedAt: { gte: completedRange.start, lt: completedRange.end },
        }),
        include: BOARD_LABOR_INCLUDE,
        orderBy: [{ completedAt: 'desc' }, { id: 'asc' }],
        take: 30,
      }),
    ]);

    const queues = mechanics.map((mechanic) => ({
      mechanic,
      labors: plannedLabors
        .filter((labor) => labor.mechanicId === mechanic.id)
        .map((labor) => this.toBoardLabor(labor, date)),
    }));

    return {
      date: dateValue,
      revision: day?.revision ?? 0,
      timeZone,
      queues,
      completedToday: completedLabors.map((labor) =>
        this.toBoardLabor(labor, date),
      ),
    };
  }

  async getBacklog(tenantId: string) {
    const labors = await this.prisma.workOrderServiceLabor.findMany({
      where: TenantPrisma.where(tenantId, {
        status: { in: OPEN_LABOR_STATUSES },
        plannedDate: null,
        workOrder: {
          is: {
            tenantId,
            invoicedAt: null,
            status: { notIn: CLOSED_WORK_ORDER_STATUSES },
          },
        },
      }),
      include: BOARD_LABOR_INCLUDE,
      orderBy: [{ workOrder: { priority: 'desc' } }, { createdAt: 'asc' }],
    });

    return { labors: labors.map((labor) => this.toBoardLabor(labor)) };
  }

  async updatePlan(tenantId: string, dto: UpdateWorkshopPlanDto) {
    const date = parseDateOnly(dto.date);
    const mechanicIds = dto.queues.map((queue) => queue.mechanicId);
    const laborIds = dto.queues.flatMap((queue) => queue.laborIds);

    if (new Set(mechanicIds).size !== mechanicIds.length) {
      throw new BadRequestException('Each mechanic may appear only once');
    }
    if (new Set(laborIds).size !== laborIds.length) {
      throw new BadRequestException('Each labor may appear only once');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const [mechanics, labors] = await Promise.all([
          tx.user.findMany({
            where: {
              tenantId,
              id: { in: mechanicIds },
              role: { in: ASSIGNABLE_ROLES },
            },
            select: { id: true },
          }),
          tx.workOrderServiceLabor.findMany({
            where: TenantPrisma.where(tenantId, {
              id: { in: laborIds },
              status: { in: OPEN_LABOR_STATUSES },
              workOrder: {
                is: {
                  tenantId,
                  invoicedAt: null,
                  status: { notIn: CLOSED_WORK_ORDER_STATUSES },
                },
              },
            }),
            select: { id: true },
          }),
        ]);

        if (mechanics.length !== mechanicIds.length) {
          throw new NotFoundException('Mechanic not found');
        }
        if (labors.length !== laborIds.length) {
          throw new NotFoundException('Open labor not found');
        }

        const existingDay = await tx.workshopBoardDay.findUnique({
          where: { tenantId_date: { tenantId, date } },
          select: { id: true, revision: true },
        });
        if ((existingDay?.revision ?? 0) !== dto.expectedRevision) {
          throw new ConflictException(
            'Workshop plan has changed; reload and retry',
          );
        }

        let revision: number;
        if (existingDay) {
          const updated = await tx.workshopBoardDay.updateMany({
            where: {
              id: existingDay.id,
              tenantId,
              revision: dto.expectedRevision,
            },
            data: { revision: { increment: 1 } },
          });
          if (updated.count !== 1) {
            throw new ConflictException(
              'Workshop plan has changed; reload and retry',
            );
          }
          revision = dto.expectedRevision + 1;
        } else {
          await tx.workshopBoardDay.create({
            data: { tenantId, date, revision: 1 },
          });
          revision = 1;
        }

        await tx.workOrderServiceLabor.updateMany({
          where: TenantPrisma.where(tenantId, {
            plannedDate: date,
            ...(laborIds.length > 0 ? { id: { notIn: laborIds } } : {}),
            status: { in: OPEN_LABOR_STATUSES },
          }),
          data: { plannedDate: null, plannedPosition: null, mechanicId: null },
        });

        for (const queue of dto.queues) {
          for (const [plannedPosition, laborId] of queue.laborIds.entries()) {
            const updated = await tx.workOrderServiceLabor.updateMany({
              where: TenantPrisma.where(tenantId, {
                id: laborId,
                status: { in: OPEN_LABOR_STATUSES },
              }),
              data: {
                plannedDate: date,
                plannedPosition,
                mechanicId: queue.mechanicId,
              },
            });
            if (updated.count !== 1) {
              throw new ConflictException(
                'A labor changed while updating the plan',
              );
            }
          }
        }

        return { date: dto.date, revision };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Workshop plan has changed; reload and retry',
        );
      }
      throw error;
    }
  }

  async startLabor(tenantId: string, actor: CurrentUser, laborId: string) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const labor = await this.getActionableLabor(tx, tenantId, laborId, actor);
      if (labor.status === WorkOrderServiceLaborStatus.DONE) {
        throw new ConflictException('Completed labor must be reopened first');
      }
      if (labor.status === WorkOrderServiceLaborStatus.CANCELLED) {
        throw new ConflictException('Cancelled labor cannot be started');
      }
      if (labor.workOrder.status === WorkOrderStatus.WAITING_PARTS) {
        throw new ConflictException('Labor is blocked while waiting for parts');
      }
      if (labor.workOrder.invoicedAt) {
        throw new ConflictException('Invoiced work order cannot be changed');
      }
      if (CLOSED_WORK_ORDER_STATUSES.includes(labor.workOrder.status)) {
        throw new ConflictException('Closed work order cannot be started');
      }

      const timeEntryUserId = labor.mechanicId ?? actor.userId;
      const timeEntryUser = await tx.user.findFirst({
        where: { tenantId, id: timeEntryUserId },
        select: { id: true },
      });
      if (!timeEntryUser) {
        throw new NotFoundException('Assigned mechanic not found');
      }
      const stopped = await tx.timeEntry.findMany({
        where: { tenantId, userId: timeEntryUserId, finishedAt: null },
        select: { workOrderId: true },
      });
      await tx.timeEntry.updateMany({
        where: { tenantId, userId: timeEntryUserId, finishedAt: null },
        data: { finishedAt: now },
      });
      await tx.workOrderServiceLabor.updateMany({
        where: { tenantId, id: laborId },
        data: { status: WorkOrderServiceLaborStatus.IN_PROGRESS },
      });
      const entry = await tx.timeEntry.create({
        data: {
          tenantId,
          workOrderId: labor.workOrderId,
          workOrderServiceId: labor.serviceId,
          workOrderServiceLaborId: labor.id,
          userId: timeEntryUserId,
          startedAt: now,
        },
      });

      const workOrderIds = new Set(stopped.map((item) => item.workOrderId));
      workOrderIds.add(labor.workOrderId);
      for (const workOrderId of workOrderIds) {
        await this.workOrderTimeMetrics.recalculateForWorkOrder(
          tenantId,
          workOrderId,
          tx,
          now,
        );
      }
      return entry;
    });
  }

  async stopLabor(tenantId: string, actor: CurrentUser, laborId: string) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const labor = await this.getActionableLabor(tx, tenantId, laborId, actor);
      const result = await tx.timeEntry.updateMany({
        where: {
          tenantId,
          workOrderServiceLaborId: laborId,
          finishedAt: null,
          ...(actor.role === Role.MECHANIC ? { userId: actor.userId } : {}),
        },
        data: { finishedAt: now },
      });
      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        labor.workOrderId,
        tx,
        now,
      );
      return { laborId, stoppedEntries: result.count, status: labor.status };
    });
  }

  async completeLabor(tenantId: string, actor: CurrentUser, laborId: string) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const labor = await this.getActionableLabor(tx, tenantId, laborId, actor);
      if (labor.status === WorkOrderServiceLaborStatus.CANCELLED) {
        throw new ConflictException('Cancelled labor cannot be completed');
      }
      if (labor.status === WorkOrderServiceLaborStatus.DONE) {
        throw new ConflictException('Labor is already completed');
      }
      if (labor.workOrder.status === WorkOrderStatus.WAITING_PARTS) {
        throw new ConflictException('Labor is blocked while waiting for parts');
      }
      if (labor.workOrder.invoicedAt) {
        throw new ConflictException('Invoiced work order cannot be changed');
      }
      if (CLOSED_WORK_ORDER_STATUSES.includes(labor.workOrder.status)) {
        throw new ConflictException('Closed work order cannot be changed');
      }
      await tx.timeEntry.updateMany({
        where: { tenantId, workOrderServiceLaborId: laborId, finishedAt: null },
        data: { finishedAt: now },
      });
      await tx.workOrderServiceLabor.updateMany({
        where: { tenantId, id: laborId },
        data: {
          status: WorkOrderServiceLaborStatus.DONE,
          completedAt: now,
          completedByUserId: actor.userId,
        },
      });
      await this.workOrderTimeMetrics.recalculateForWorkOrder(
        tenantId,
        labor.workOrderId,
        tx,
        now,
      );
      return tx.workOrderServiceLabor.findFirst({
        where: { tenantId, id: laborId },
      });
    });
  }

  async reopenLabor(tenantId: string, laborId: string) {
    const labor = await this.prisma.workOrderServiceLabor.findFirst({
      where: {
        tenantId,
        id: laborId,
        workOrder: {
          is: {
            tenantId,
            invoicedAt: null,
            status: { notIn: CLOSED_WORK_ORDER_STATUSES },
          },
        },
      },
          select: { id: true, status: true },
    });
    if (!labor) throw new NotFoundException('Labor not found');
    if (labor.status !== WorkOrderServiceLaborStatus.DONE) {
      throw new ConflictException('Only completed labor can be reopened');
    }
    await this.prisma.workOrderServiceLabor.updateMany({
      where: {
        tenantId,
        id: laborId,
        status: WorkOrderServiceLaborStatus.DONE,
      },
      data: {
        status: WorkOrderServiceLaborStatus.PENDING,
        completedAt: null,
        completedByUserId: null,
      },
    });
    return this.prisma.workOrderServiceLabor.findFirst({
      where: { tenantId, id: laborId },
    });
  }

  async listStagingSlots(tenantId: string, availableOnly: boolean) {
    return this.prisma.stagingSlot.findMany({
      where: {
        tenantId,
        ...(availableOnly
          ? {
              isActive: true,
              assignments: { none: { tenantId, releasedAt: null } },
            }
          : {}),
      },
      include: {
        assignments: {
          where: { tenantId, releasedAt: null },
          take: 1,
          include: {
            workOrder: {
              select: {
                id: true,
                internalNumber: true,
                vehiclePlateText: true,
              },
            },
          },
        },
      },
      orderBy: { code: 'asc' },
    });
  }

  async createStagingSlot(tenantId: string, dto: CreateStagingSlotDto) {
    const code = this.normalizeSlotCode(dto.code);
    try {
      return await this.prisma.stagingSlot.create({
        data: { tenantId, code },
      });
    } catch (error) {
      this.rethrowUniqueConflict(error, 'Staging slot code already exists');
    }
  }

  async updateStagingSlot(
    tenantId: string,
    slotId: string,
    dto: UpdateStagingSlotDto,
  ) {
    const slot = await this.prisma.stagingSlot.findFirst({
      where: { tenantId, id: slotId },
      select: { id: true },
    });
    if (!slot) throw new NotFoundException('Staging slot not found');
    if (dto.isActive === false) {
      const activeAssignment =
        await this.prisma.workOrderStagingAssignment.count({
          where: { tenantId, stagingSlotId: slotId, releasedAt: null },
        });
      if (activeAssignment > 0) {
        throw new ConflictException(
          'Occupied staging slot cannot be deactivated',
        );
      }
    }
    try {
      await this.prisma.stagingSlot.updateMany({
        where: { tenantId, id: slotId },
        data: {
          ...(dto.code !== undefined
            ? { code: this.normalizeSlotCode(dto.code) }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      return this.prisma.stagingSlot.findFirst({
        where: { tenantId, id: slotId },
      });
    } catch (error) {
      this.rethrowUniqueConflict(error, 'Staging slot code already exists');
    }
  }

  async removeStagingSlot(tenantId: string, slotId: string) {
    return this.updateStagingSlot(tenantId, slotId, { isActive: false });
  }

  async assignStagingSlot(
    tenantId: string,
    workOrderId: string,
    dto: AssignStagingSlotDto,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const [workOrder, slot] = await Promise.all([
          tx.workOrder.findFirst({
            where: { tenantId, id: workOrderId },
            select: { id: true, status: true, invoicedAt: true },
          }),
          tx.stagingSlot.findFirst({
            where: { tenantId, id: dto.stagingSlotId, isActive: true },
            select: { id: true },
          }),
        ]);
        if (!workOrder) throw new NotFoundException('Work order not found');
        if (!slot) throw new NotFoundException('Active staging slot not found');
        if (CLOSED_WORK_ORDER_STATUSES.includes(workOrder.status)) {
          throw new ConflictException(
            'Closed work order cannot reserve a staging slot',
          );
        }
        if (workOrder.invoicedAt) {
          throw new ConflictException(
            'Invoiced work order cannot reserve a staging slot',
          );
        }
        return tx.workOrderStagingAssignment.create({
          data: {
            tenantId,
            workOrderId,
            stagingSlotId: dto.stagingSlotId,
            kitStatus: dto.kitStatus ?? StagingKitStatus.PENDING,
          },
          include: { stagingSlot: true },
        });
      });
    } catch (error) {
      this.rethrowUniqueConflict(
        error,
        'Work order or staging slot already has an active assignment',
      );
    }
  }

  async updateStagingAssignment(
    tenantId: string,
    workOrderId: string,
    dto: UpdateStagingAssignmentDto,
  ) {
    const assignment = await this.getActiveStagingAssignment(
      tenantId,
      workOrderId,
    );
    await this.prisma.workOrderStagingAssignment.updateMany({
      where: { tenantId, id: assignment.id, releasedAt: null },
      data: {
        ...(dto.kitStatus !== undefined ? { kitStatus: dto.kitStatus } : {}),
        ...(dto.needsReview !== undefined
          ? { needsReview: dto.needsReview }
          : {}),
      },
    });
    return this.prisma.workOrderStagingAssignment.findFirst({
      where: { tenantId, id: assignment.id },
      include: { stagingSlot: true },
    });
  }

  async releaseStagingSlot(tenantId: string, workOrderId: string) {
    const assignment = await this.getActiveStagingAssignment(
      tenantId,
      workOrderId,
    );
    const releasedAt = new Date();
    const result = await this.prisma.workOrderStagingAssignment.updateMany({
      where: { tenantId, id: assignment.id, releasedAt: null },
      data: { releasedAt },
    });
    if (result.count !== 1) {
      throw new ConflictException('Staging assignment was already released');
    }
    return { id: assignment.id, releasedAt };
  }

  async addPickupNote(
    tenantId: string,
    actor: CurrentUser,
    workOrderId: string,
    dto: StagingPickupNoteDto,
  ) {
    const assignment = await this.getActiveStagingAssignment(
      tenantId,
      workOrderId,
    );
    if (actor.role === Role.MECHANIC) {
      const ownLabor = await this.prisma.workOrderServiceLabor.count({
        where: {
          tenantId,
          workOrderId,
          mechanicId: actor.userId,
          status: { in: OPEN_LABOR_STATUSES },
        },
      });
      if (ownLabor === 0) {
        throw new ForbiddenException(
          'Mechanic may only annotate assigned work orders',
        );
      }
    } else if (!MANAGER_ROLES.includes(actor.role)) {
      throw new ForbiddenException(
        'Not allowed to annotate this staging assignment',
      );
    }
    await this.prisma.workOrderStagingAssignment.updateMany({
      where: { tenantId, id: assignment.id, releasedAt: null },
      data: {
        pickupNote: dto.note.trim(),
        pickupNotedAt: new Date(),
        pickupByUserId: actor.userId,
      },
    });
    return this.prisma.workOrderStagingAssignment.findFirst({
      where: { tenantId, id: assignment.id },
      include: { stagingSlot: true },
    });
  }

  private async getActionableLabor(
    db: Prisma.TransactionClient,
    tenantId: string,
    laborId: string,
    actor: CurrentUser,
  ) {
    const labor = await db.workOrderServiceLabor.findFirst({
      where: { tenantId, id: laborId },
      select: {
        id: true,
        workOrderId: true,
        serviceId: true,
        mechanicId: true,
        status: true,
        workOrder: { select: { status: true, invoicedAt: true } },
      },
    });
    if (!labor) throw new NotFoundException('Labor not found');
    if (actor.role === Role.MECHANIC && labor.mechanicId !== actor.userId) {
      throw new ForbiddenException('Mechanic may only act on assigned labor');
    }
    if (actor.role !== Role.MECHANIC && !MANAGER_ROLES.includes(actor.role)) {
      throw new ForbiddenException('Not allowed to act on this labor');
    }
    return labor;
  }

  private async getActiveStagingAssignment(
    tenantId: string,
    workOrderId: string,
  ) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { tenantId, id: workOrderId },
      select: { id: true },
    });
    if (!workOrder) throw new NotFoundException('Work order not found');
    const assignment = await this.prisma.workOrderStagingAssignment.findFirst({
      where: { tenantId, workOrderId, releasedAt: null },
    });
    if (!assignment)
      throw new NotFoundException('Active staging assignment not found');
    return assignment;
  }

  private async getTenantTimeZone(tenantId: string) {
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: { timeZone: true },
    });
    return settings?.timeZone ?? 'Europe/Madrid';
  }

  private toBoardLabor(labor: any, selectedDate?: Date) {
    const allLabors = labor.workOrder.workOrderServiceLabors as Array<{
      status: WorkOrderServiceLaborStatus;
    }>;
    const completed = allLabors.filter(
      (item) => item.status === WorkOrderServiceLaborStatus.DONE,
    ).length;
    const parts = labor.workOrder.workOrderParts as Array<any>;
    const activeEntry = labor.timeEntries[0] ?? null;
    const isBlocked = labor.workOrder.status === WorkOrderStatus.WAITING_PARTS;
    const executionStatus = isBlocked
      ? 'BLOCKED'
      : labor.status === WorkOrderServiceLaborStatus.IN_PROGRESS
        ? activeEntry
          ? 'IN_PROGRESS'
          : 'PAUSED'
        : labor.status;
    return {
      id: labor.id,
      name: labor.name,
      description: labor.description,
      status: labor.status,
      executionStatus,
      mechanicId: labor.mechanicId,
      plannedDate: labor.plannedDate,
      plannedPosition: labor.plannedPosition,
      estimatedMinutes: labor.estimatedMinutes,
      completedAt: labor.completedAt,
      activeTimeEntry: activeEntry,
      isBlocked,
      isOverdue:
        !!selectedDate &&
        !!labor.plannedDate &&
        labor.plannedDate.getTime() < selectedDate.getTime(),
      service: labor.service,
      workOrder: {
        id: labor.workOrder.id,
        internalNumber: labor.workOrder.internalNumber,
        status: labor.workOrder.status,
        priority: labor.workOrder.priority,
        plate:
          labor.workOrder.vehicle?.plate ??
          labor.workOrder.vehiclePlateText ??
          null,
        vehicle: labor.workOrder.vehicle
          ? {
              id: labor.workOrder.vehicle.id,
              brand: labor.workOrder.vehicle.brand,
              model: labor.workOrder.vehicle.model,
            }
          : null,
        progress: { completed, total: allLabors.length },
      },
      staging: labor.workOrder.stagingAssignments[0] ?? null,
      parts: parts.slice(0, 2),
      remainingParts: Math.max(0, parts.length - 2),
    };
  }

  private normalizeSlotCode(code: string) {
    const normalized = code.trim().toUpperCase();
    if (!normalized)
      throw new BadRequestException('Staging slot code is required');
    return normalized;
  }

  private rethrowUniqueConflict(error: unknown, message: string): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(message);
    }
    throw error;
  }
}
