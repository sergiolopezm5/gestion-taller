import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeTags } from '../common/utils/tags.util';
import { toDecimal } from '../common/utils/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { WorkOrderTagColorKey } from '../work-orders/dto/update-work-order-tags.dto';
import { CreateWorkOrderServiceLaborDto } from './dto/create-work-order-service-labor.dto';
import { CreateWorkOrderServiceDto } from './dto/create-work-order-service.dto';
import { UpdateWorkOrderServiceLaborDto } from './dto/update-work-order-service-labor.dto';
import { UpdateWorkOrderServiceDto } from './dto/update-work-order-service.dto';
import { ReorderWorkOrderServicesDto } from './dto/reorder-work-order-services.dto';

@Injectable()
export class WorkOrderServicesService {
  constructor(private readonly prisma: PrismaService) {}

  async listServices(tenantId: string, workOrderId: string) {
    await this.ensureWorkOrderExists(tenantId, workOrderId);

    return this.prisma.workOrderService.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async createService(tenantId: string, workOrderId: string, dto: CreateWorkOrderServiceDto) {
    await this.ensureWorkOrderExists(tenantId, workOrderId);

    return this.prisma.$transaction(async (tx) => {
      const nextPosition =
        dto.position ??
        (await tx.workOrderService.count({
          where: TenantPrisma.where(tenantId, { workOrderId }),
        }));

      return tx.workOrderService.create({
        data: TenantPrisma.createData(tenantId, {
          workOrderId,
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          note: dto.note?.trim() || null,
          position: nextPosition,
          tags: normalizeTags(dto.tags),
        }),
      });
    });
  }

  async updateService(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    dto: UpdateWorkOrderServiceDto,
  ) {
    await this.ensureServiceBelongsToWorkOrder(tenantId, workOrderId, serviceId);

    await this.prisma.workOrderService.updateMany({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.note !== undefined ? { note: dto.note?.trim() || null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        ...(dto.tags !== undefined ? { tags: normalizeTags(dto.tags) } : {}),
      },
    });

    return this.prisma.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
    });
  }

  async deleteService(tenantId: string, workOrderId: string, serviceId: string) {
    await this.ensureServiceBelongsToWorkOrder(tenantId, workOrderId, serviceId);

    const [laborsCount, partsCount] = await Promise.all([
      this.prisma.workOrderServiceLabor.count({
        where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
      }),
      this.prisma.workOrderPart.count({
        where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
      }),
    ]);

    if (laborsCount > 0 || partsCount > 0) {
      throw new ConflictException(
        'Cannot delete service with associated labors or parts',
      );
    }

    const result = await this.prisma.workOrderService.deleteMany({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
    });

    if (result.count === 0) {
      throw new NotFoundException('Work order service not found');
    }

    return { success: true };
  }

  async reorderServices(
    tenantId: string,
    workOrderId: string,
    orderedIds: ReorderWorkOrderServicesDto['orderedIds'],
  ) {
    await this.ensureWorkOrderExists(tenantId, workOrderId);
    const cleanIds = Array.from(new Set(orderedIds.map((value) => value.trim()).filter(Boolean)));

    const existing = await this.prisma.workOrderService.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      select: { id: true, position: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });

    if (existing.length === 0) return { success: true };
    if (cleanIds.length !== existing.length) {
      throw new ConflictException('Ordered ids must include all services exactly once');
    }

    const existingIds = new Set(existing.map((item) => item.id));
    for (const id of cleanIds) {
      if (!existingIds.has(id)) {
        throw new NotFoundException(`Work order service not found: ${id}`);
      }
    }

    await this.prisma.$transaction(
      cleanIds.map((id, index) =>
        this.prisma.workOrderService.updateMany({
          where: TenantPrisma.where(tenantId, { id, workOrderId }),
          data: { position: index },
        }),
      ),
    );

    return { success: true };
  }

  async listLabors(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
  ) {
    await this.ensureServiceBelongsToWorkOrder(tenantId, workOrderId, serviceId);

    return this.prisma.workOrderServiceLabor.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async createLabor(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    dto: CreateWorkOrderServiceLaborDto,
  ) {
    await this.ensureServiceBelongsToWorkOrder(tenantId, workOrderId, serviceId);
    if (dto.mechanicId) {
      await this.ensureMechanicExistsInTenant(tenantId, dto.mechanicId);
    }

    return this.prisma.$transaction(async (tx) => {
      const nextPosition =
        dto.position ??
        (await tx.workOrderServiceLabor.count({
          where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
        }));

      return tx.workOrderServiceLabor.create({
        data: (() => {
          const tags = normalizeTags(dto.tags);
          const tagColors = this.normalizeTagColorsMap(dto.tagColors, tags);
          return TenantPrisma.createData(tenantId, {
            workOrderId,
            serviceId,
            position: nextPosition,
            mechanicId: dto.mechanicId ?? null,
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            status: dto.status ?? 'PENDING',
            tags,
            tagColors,
            estimatedMinutes: dto.estimatedMinutes ?? null,
            billedMinutes: dto.billedMinutes ?? null,
            rateSnapshot: toDecimal(dto.rateSnapshot),
            discountAmount: toDecimal(dto.discountAmount),
            subtotalSnapshot: toDecimal(dto.subtotalSnapshot),
          });
        })(),
      });
    });
  }

  async updateLabor(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    laborId: string,
    dto: UpdateWorkOrderServiceLaborDto,
  ) {
    await this.ensureLaborBelongsToServiceAndWorkOrder(tenantId, workOrderId, serviceId, laborId);
    if (dto.mechanicId) {
      await this.ensureMechanicExistsInTenant(tenantId, dto.mechanicId);
    }

    const nextTags = dto.tags !== undefined ? normalizeTags(dto.tags) : undefined;
    const currentLabor = await this.prisma.workOrderServiceLabor.findFirst({
      where: TenantPrisma.where(tenantId, { id: laborId, workOrderId, serviceId }),
      select: { tags: true, tagColors: true },
    });
    const resolvedTags = nextTags ?? currentLabor?.tags ?? [];
    const nextTagColors =
      dto.tagColors !== undefined || dto.tags !== undefined
        ? this.normalizeTagColorsMap(
            dto.tagColors !== undefined
              ? dto.tagColors
              : this.normalizeTagColorsMap(currentLabor?.tagColors, currentLabor?.tags ?? []),
            resolvedTags,
          )
        : undefined;

    await this.prisma.workOrderServiceLabor.updateMany({
      where: TenantPrisma.where(tenantId, { id: laborId, workOrderId, serviceId }),
      data: {
        ...(dto.mechanicId !== undefined ? { mechanicId: dto.mechanicId || null } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(nextTags !== undefined ? { tags: nextTags } : {}),
        ...(nextTagColors !== undefined ? { tagColors: nextTagColors } : {}),
        ...(dto.estimatedMinutes !== undefined ? { estimatedMinutes: dto.estimatedMinutes ?? null } : {}),
        ...(dto.billedMinutes !== undefined ? { billedMinutes: dto.billedMinutes ?? null } : {}),
        ...(dto.rateSnapshot !== undefined ? { rateSnapshot: toDecimal(dto.rateSnapshot) } : {}),
        ...(dto.discountAmount !== undefined
          ? { discountAmount: toDecimal(dto.discountAmount) }
          : {}),
        ...(dto.subtotalSnapshot !== undefined
          ? { subtotalSnapshot: toDecimal(dto.subtotalSnapshot) }
          : {}),
      },
    });

    return this.prisma.workOrderServiceLabor.findFirst({
      where: TenantPrisma.where(tenantId, { id: laborId, workOrderId, serviceId }),
    });
  }

  async deleteLabor(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    laborId: string,
  ) {
    await this.ensureLaborBelongsToServiceAndWorkOrder(tenantId, workOrderId, serviceId, laborId);

    const partsCount = await this.prisma.workOrderPart.count({
      where: TenantPrisma.where(tenantId, { workOrderId, laborId }),
    });

    if (partsCount > 0) {
      throw new ConflictException('Cannot delete labor with associated parts');
    }

    const result = await this.prisma.workOrderServiceLabor.deleteMany({
      where: TenantPrisma.where(tenantId, { id: laborId, workOrderId, serviceId }),
    });

    if (result.count === 0) {
      throw new NotFoundException('Work order service labor not found');
    }

    return { success: true };
  }

  async reorderLabors(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    orderedIds: string[],
  ) {
    await this.ensureServiceBelongsToWorkOrder(tenantId, workOrderId, serviceId);
    const cleanIds = Array.from(new Set(orderedIds.map((value) => value.trim()).filter(Boolean)));

    const existing = await this.prisma.workOrderServiceLabor.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId, serviceId }),
      select: { id: true, position: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });

    if (existing.length === 0) return { success: true };
    if (cleanIds.length !== existing.length) {
      throw new ConflictException('Ordered ids must include all service labors exactly once');
    }

    const existingIds = new Set(existing.map((item) => item.id));
    for (const id of cleanIds) {
      if (!existingIds.has(id)) {
        throw new NotFoundException(`Work order service labor not found: ${id}`);
      }
    }

    await this.prisma.$transaction(
      cleanIds.map((id, index) =>
        this.prisma.workOrderServiceLabor.updateMany({
          where: TenantPrisma.where(tenantId, { id, workOrderId, serviceId }),
          data: { position: index },
        }),
      ),
    );

    return { success: true };
  }

  private async ensureWorkOrderExists(
    tenantId: string,
    workOrderId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    const workOrder = await db.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true },
    });

    if (!workOrder) throw new NotFoundException('Work order not found');
    return workOrder;
  }

  private async ensureServiceBelongsToWorkOrder(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    await this.ensureWorkOrderExists(tenantId, workOrderId, tx);

    const service = await db.workOrderService.findFirst({
      where: TenantPrisma.where(tenantId, { id: serviceId, workOrderId }),
      select: { id: true },
    });

    if (!service) throw new NotFoundException('Work order service not found');
    return service;
  }

  private async ensureLaborBelongsToServiceAndWorkOrder(
    tenantId: string,
    workOrderId: string,
    serviceId: string,
    laborId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    await this.ensureServiceBelongsToWorkOrder(tenantId, workOrderId, serviceId, tx);

    const labor = await db.workOrderServiceLabor.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: laborId,
        workOrderId,
        serviceId,
      }),
      select: { id: true },
    });

    if (!labor) throw new NotFoundException('Work order service labor not found');
    return labor;
  }

  private async ensureMechanicExistsInTenant(
    tenantId: string,
    mechanicId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    const user = await db.user.findFirst({
      where: TenantPrisma.where(tenantId, { id: mechanicId }),
      select: { id: true },
    });

    if (!user) throw new NotFoundException('Mechanic not found');
    return user;
  }

  private normalizeTagColorsMap(value?: Prisma.JsonValue | Record<string, string> | null, tags: string[] = []) {
    const source =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const validColors = new Set(Object.values(WorkOrderTagColorKey));
    const allowedTags = new Set(tags);
    const result: Record<string, WorkOrderTagColorKey> = {};

    for (const [tag, rawColor] of Object.entries(source)) {
      if (!allowedTags.has(tag)) continue;
      if (typeof rawColor !== 'string') continue;
      const color = rawColor.toLowerCase();
      if (validColors.has(color as WorkOrderTagColorKey)) {
        result[tag] = color as WorkOrderTagColorKey;
      }
    }
    return result;
  }
}
