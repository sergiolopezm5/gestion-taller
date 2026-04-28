import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { StartOwnEntryDto } from './dto/start-own-entry.dto';
import { AdminCreateEntryDto } from './dto/admin-create-entry.dto';
import { UpdateEntryDto } from './dto/update-entry.dto';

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
  constructor(private prisma: PrismaService) {}

  async list(
    tenantId: string,
    currentUserId: string,
    currentRole: Role,
    query: { workOrderId?: string; userId?: string; active?: string },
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
    const wo = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.workOrderId }),
      select: { id: true },
    });
    if (!wo) throw new NotFoundException('Work order not found');

    if (dto.workOrderServiceId) {
      const svc = await this.prisma.workOrderService.findFirst({
        where: TenantPrisma.where(tenantId, {
          id: dto.workOrderServiceId,
          workOrderId: dto.workOrderId,
        }),
        select: { id: true },
      });
      if (!svc) throw new NotFoundException('Work order service not found');
    }

    // Auto-stop any currently running entry for this user
    await this.autoStopRunning(tenantId, userId);

    return this.prisma.timeEntry.create({
      data: {
        tenantId,
        workOrderId: dto.workOrderId,
        userId,
        workOrderServiceId: dto.workOrderServiceId ?? null,
        startedAt: new Date(),
        notes: dto.notes ?? null,
      },
      include: ENTRY_INCLUDE,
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

    return this.prisma.timeEntry.update({
      where: { id: entryId },
      data: { finishedAt: new Date() },
      include: ENTRY_INCLUDE,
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

    const targetUser = await this.prisma.user.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.userId }),
      select: { id: true },
    });
    if (!targetUser) throw new NotFoundException('User not found');

    const wo = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.workOrderId }),
      select: { id: true },
    });
    if (!wo) throw new NotFoundException('Work order not found');

    if (dto.workOrderServiceId) {
      const svc = await this.prisma.workOrderService.findFirst({
        where: TenantPrisma.where(tenantId, {
          id: dto.workOrderServiceId,
          workOrderId: dto.workOrderId,
        }),
        select: { id: true },
      });
      if (!svc) throw new NotFoundException('Work order service not found');
    }

    const startedAt = new Date(dto.startedAt);
    const finishedAt = dto.finishedAt ? new Date(dto.finishedAt) : null;

    if (finishedAt && finishedAt <= startedAt) {
      throw new BadRequestException('finishedAt must be after startedAt');
    }

    // If creating an open entry (no finishedAt), auto-stop existing running entry
    if (!finishedAt) {
      await this.autoStopRunning(tenantId, dto.userId);
    }

    return this.prisma.timeEntry.create({
      data: {
        tenantId,
        workOrderId: dto.workOrderId,
        userId: dto.userId,
        workOrderServiceId: dto.workOrderServiceId ?? null,
        startedAt,
        finishedAt,
        notes: dto.notes ?? null,
      },
      include: ENTRY_INCLUDE,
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

    if (dto.workOrderServiceId !== undefined && dto.workOrderServiceId !== null) {
      const svc = await this.prisma.workOrderService.findFirst({
        where: TenantPrisma.where(tenantId, {
          id: dto.workOrderServiceId,
          workOrderId: entry.workOrderId,
        }),
        select: { id: true },
      });
      if (!svc) throw new NotFoundException('Work order service not found');
    }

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

    return this.prisma.timeEntry.update({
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
  }

  async adminDelete(tenantId: string, entryId: string, actorRole: Role) {
    if (!MANAGEMENT_ROLES.includes(actorRole)) {
      throw new ForbiddenException('Not allowed to delete entries');
    }

    const entry = await this.prisma.timeEntry.findFirst({
      where: TenantPrisma.where(tenantId, { id: entryId }),
    });
    if (!entry) throw new NotFoundException('Time entry not found');

    await this.prisma.timeEntry.delete({ where: { id: entryId } });
    return { id: entryId };
  }

  private async autoStopRunning(tenantId: string, userId: string) {
    const running = await this.prisma.timeEntry.findFirst({
      where: TenantPrisma.where(tenantId, { userId, finishedAt: null }),
      select: { id: true },
    });
    if (running) {
      await this.prisma.timeEntry.update({
        where: { id: running.id },
        data: { finishedAt: new Date() },
      });
    }
  }
}
