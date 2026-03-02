import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateWorkOrderDto } from './dto/create-work-order.dto';
import { WorkOrderStatus } from '@prisma/client';
import {
  UpdateWorkOrderTagsDto,
  WorkOrderTagAction,
  WorkOrderTagColorKey,
} from './dto/update-work-order-tags.dto';
import { UpdateWorkOrderDto } from './dto/update-work-order.dto';

@Injectable()
export class WorkOrdersService {
  constructor(private prisma: PrismaService) {}

  private getDb(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  async list(tenantId: string, status?: WorkOrderStatus, searchRaw?: string) {
    const search = searchRaw?.trim();
    return this.prisma.workOrder.findMany({
      where: TenantPrisma.where(tenantId, {
        ...(status ? { status } : {}),
        ...(search
          ? {
              OR: [
                { notes: { contains: search, mode: 'insensitive' } },
                { customer: { is: { name: { contains: search, mode: 'insensitive' } } } },
                { customer: { is: { phone: { contains: search, mode: 'insensitive' } } } },
                { vehicle: { is: { plate: { contains: search, mode: 'insensitive' } } } },
                { vehicle: { is: { brand: { contains: search, mode: 'insensitive' } } } },
                { vehicle: { is: { model: { contains: search, mode: 'insensitive' } } } },
                { tags: { hasSome: [search] } },
              ],
            }
          : {}),
      }),
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true } },
        vehicle: {
          select: { id: true, plate: true, brand: true, model: true },
        },
      },
    });
  }

  async getById(tenantId: string, id: string) {
    const wo = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        customer: true,
        vehicle: true,
      },
    });

    if (!wo) throw new NotFoundException('Work order not found');
    return wo;
  }

  async create(tenantId: string, dto: CreateWorkOrderDto) {
    return this.createStandard(tenantId, dto);
  }

  private async createStandard(
    tenantId: string,
    dto: CreateWorkOrderDto,
    tx?: Prisma.TransactionClient,
  ) {
    const db = this.getDb(tx);
    // Validar customer pertenece al tenant
    const customer = await db.customer.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.customerId }),
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    // Validar vehicle pertenece al tenant y al customer (consistencia)
    const vehicle = await db.vehicle.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: dto.vehicleId,
        customerId: dto.customerId,
      }),
      select: { id: true },
    });
    if (!vehicle)
      throw new NotFoundException('Vehicle not found for this customer');

    return db.workOrder.create({
      data: TenantPrisma.createData(tenantId, {
        customerId: dto.customerId,
        vehicleId: dto.vehicleId,
        km: dto.km,
        fuelLevel: dto.fuelLevel,
        notes: dto.notes?.trim(),
        consentGiven: dto.consentGiven ?? false,
      }),
    });
  }

  async createFromAppointmentPartial(
    tenantId: string,
    payload: {
      customerId?: string | null;
      vehicleId?: string | null;
      notes?: string | null;
      km?: number | null;
      fuelLevel?: number | null;
      consentGiven?: boolean;
    },
    tx?: Prisma.TransactionClient,
  ) {
    const db = this.getDb(tx);

    if (payload.customerId) {
      const customer = await db.customer.findFirst({
        where: TenantPrisma.where(tenantId, { id: payload.customerId }),
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('Customer not found');
    }

    if (payload.vehicleId) {
      const vehicle = await db.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: payload.vehicleId }),
        select: { id: true, customerId: true },
      });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
      if (payload.customerId && vehicle.customerId !== payload.customerId) {
        throw new NotFoundException('Vehicle not found for this customer');
      }
    }

    return db.workOrder.create({
      data: TenantPrisma.createData(tenantId, {
        customerId: payload.customerId ?? null,
        vehicleId: payload.vehicleId ?? null,
        km: payload.km ?? null,
        fuelLevel: payload.fuelLevel ?? null,
        notes: payload.notes?.trim() || null,
        consentGiven: payload.consentGiven ?? false,
      }),
    });
  }

  async update(tenantId: string, id: string, dto: UpdateWorkOrderDto) {
    const existing = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: {
        id: true,
        customerId: true,
        vehicleId: true,
      },
    });

    if (!existing) throw new NotFoundException('Work order not found');

    const nextCustomerId = Object.prototype.hasOwnProperty.call(dto, 'customerId')
      ? (dto.customerId ?? null)
      : existing.customerId;
    const nextVehicleId = Object.prototype.hasOwnProperty.call(dto, 'vehicleId')
      ? (dto.vehicleId ?? null)
      : existing.vehicleId;

    if (nextCustomerId) {
      const customer = await this.prisma.customer.findFirst({
        where: TenantPrisma.where(tenantId, { id: nextCustomerId }),
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('Customer not found');
    }

    if (nextVehicleId) {
      const vehicle = await this.prisma.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: nextVehicleId }),
        select: { id: true, customerId: true },
      });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
      if (nextCustomerId && vehicle.customerId !== nextCustomerId) {
        throw new BadRequestException('Vehicle does not belong to the selected customer');
      }
    }

    const data: Prisma.WorkOrderUncheckedUpdateManyInput = {};

    if (Object.prototype.hasOwnProperty.call(dto, 'customerId')) {
      data.customerId = dto.customerId ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'vehicleId')) {
      data.vehicleId = dto.vehicleId ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'km')) {
      data.km = dto.km ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'fuelLevel')) {
      data.fuelLevel = dto.fuelLevel ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'notes')) {
      data.notes = dto.notes?.trim() || null;
    }

    if (Object.keys(data).length === 0) {
      return this.getById(tenantId, id);
    }

    await this.prisma.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data,
    });

    return this.getById(tenantId, id);
  }

  async updateStatus(tenantId: string, id: string, status: WorkOrderStatus) {
    const mappedColumn = await this.prisma.workOrderColumn.findFirst({
      where: TenantPrisma.where(tenantId, {
        mappedStatus: status,
        isArchived: false,
      }),
      select: { id: true },
      orderBy: { position: 'asc' },
    });

    // updateMany para asegurar tenant-safe sin leak
    const result = await this.prisma.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        status,
        ...(mappedColumn ? { workOrderColumnId: mappedColumn.id } : {}),
      },
    });

    if (result.count === 0) throw new NotFoundException('Work order not found');
    return this.getById(tenantId, id);
  }

  async updateTags(tenantId: string, id: string, dto: UpdateWorkOrderTagsDto) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      select: { id: true, tags: true, tagColors: true },
    });

    if (!workOrder) throw new NotFoundException('Work order not found');

    const tag = dto.tag.trim();
    if (!tag) {
      throw new BadRequestException('Tag is required');
    }

    let nextTags = [...workOrder.tags];
    const nextTagColors = this.normalizeTagColorsMap(workOrder.tagColors);

    if (dto.action === WorkOrderTagAction.ADD) {
      if (!nextTags.includes(tag)) {
        nextTags = [...nextTags, tag];
      }
      nextTagColors[tag] = dto.colorKey ?? WorkOrderTagColorKey.SLATE;
    }

    if (dto.action === WorkOrderTagAction.REMOVE) {
      nextTags = nextTags.filter((currentTag) => currentTag !== tag);
      delete nextTagColors[tag];
    }

    await this.prisma.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        tags: nextTags,
        tagColors: nextTagColors,
      },
    });

    return { id: workOrder.id, tags: nextTags, tagColors: nextTagColors };
  }

  private normalizeTagColorsMap(value: Prisma.JsonValue | null | undefined) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {} as Record<string, WorkOrderTagColorKey>;

    const result: Record<string, WorkOrderTagColorKey> = {};
    for (const [key, raw] of Object.entries(value)) {
      if (typeof raw !== 'string') continue;
      if (Object.values(WorkOrderTagColorKey).includes(raw as WorkOrderTagColorKey)) {
        result[key] = raw as WorkOrderTagColorKey;
      }
    }
    return result;
  }
}
