import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateVehicleDto } from './dto/create-vehicle.dto';

@Injectable()
export class VehiclesService {
  constructor(private prisma: PrismaService) {}

  async list(tenantId: string, customerId?: string) {
    return this.prisma.vehicle.findMany({
      where: TenantPrisma.where(tenantId, customerId ? { customerId } : {}),
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(tenantId: string, dto: CreateVehicleDto) {
    // validar que el customer pertenece al tenant
    const customer = await this.prisma.customer.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.customerId }),
      select: { id: true },
    });

    if (!customer) throw new NotFoundException('Customer not found');

    return this.prisma.vehicle.create({
      data: TenantPrisma.createData(tenantId, {
        customerId: dto.customerId,
        plate: dto.plate.toUpperCase().trim(),
        brand: dto.brand?.trim(),
        model: dto.model?.trim(),
        vin: dto.vin?.trim(),
      }),
    });
  }
}
