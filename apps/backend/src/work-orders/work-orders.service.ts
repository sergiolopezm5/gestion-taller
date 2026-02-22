import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateWorkOrderDto } from './dto/create-work-order.dto';
import { WorkOrderStatus } from '@prisma/client';

@Injectable()
export class WorkOrdersService {
  constructor(private prisma: PrismaService) {}

  private getDb(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  async list(tenantId: string, status?: WorkOrderStatus) {
    return this.prisma.workOrder.findMany({
      where: TenantPrisma.where(tenantId, status ? { status } : {}),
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

  async updateStatus(tenantId: string, id: string, status: WorkOrderStatus) {
    // updateMany para asegurar tenant-safe sin leak
    const result = await this.prisma.workOrder.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: { status },
    });

    if (result.count === 0) throw new NotFoundException('Work order not found');
    return this.getById(tenantId, id);
  }
}
