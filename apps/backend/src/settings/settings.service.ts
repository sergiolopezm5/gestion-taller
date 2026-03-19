import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { UpdateTenantSettingsDto } from './dto/update-tenant-settings.dto';

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async getOrCreateByTenant(tenantId: string) {
    const existing = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
    });

    if (existing) return existing;

    return this.prisma.tenantSettings.create({
      data: TenantPrisma.createData(tenantId),
    });
  }

  async upsertByTenant(tenantId: string, dto: UpdateTenantSettingsDto) {
    if (dto.workdayStartTime != null || dto.workdayEndTime != null) {
      this.validateWorkdayRange(dto.workdayStartTime, dto.workdayEndTime);
    }

    return this.prisma.tenantSettings.upsert({
      where: { tenantId },
      create: TenantPrisma.createData(tenantId, dto),
      update: dto,
    });
  }

  private validateWorkdayRange(startTime: string, endTime: string) {
    const startMinutes = this.toMinutes(startTime);
    const endMinutes = this.toMinutes(endTime);

    if (startMinutes >= endMinutes) {
      throw new BadRequestException(
        'workdayStartTime must be earlier than workdayEndTime',
      );
    }
  }

  private toMinutes(value: string) {
    const [hh, mm] = value.split(':').map((part) => Number(part));
    return hh * 60 + mm;
  }
}
