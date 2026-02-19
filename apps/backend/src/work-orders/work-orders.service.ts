import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateWorkOrderDto } from './dto/create-work-order.dto';
import { WorkOrderStatus } from '@prisma/client';

@Injectable()
export class WorkOrdersService {
  constructor(private prisma: PrismaService) {}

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
    // Validar customer pertenece al tenant
    const customer = await this.prisma.customer.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.customerId }),
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    // Validar vehicle pertenece al tenant y al customer (consistencia)
    const vehicle = await this.prisma.vehicle.findFirst({
      where: TenantPrisma.where(tenantId, {
        id: dto.vehicleId,
        customerId: dto.customerId,
      }),
      select: { id: true },
    });
    if (!vehicle)
      throw new NotFoundException('Vehicle not found for this customer');

    return this.prisma.workOrder.create({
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
