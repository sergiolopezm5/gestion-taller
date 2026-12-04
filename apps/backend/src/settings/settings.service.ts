import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { UpdateTenantSettingsDto } from './dto/update-tenant-settings.dto';
import {
  spansToMinutes,
  validateWeeklySchedule,
  WEEKDAY_KEYS,
} from '../capacity/weekly-schedule';
import { minutesToHhmm } from '../common/time/zoned-time';

/**
 * Columnas de las claves de IA y voz a texto (cifrado, IV, etiqueta y vista previa). Nunca
 * salen por `GET/PUT /settings` (SEC-27): sus servicios (`ai-settings`, `assistant-settings`)
 * las leen por su cuenta.
 */
const SECRET_COLUMN = /^(aiApiKey|voiceSttApiKey)/;

/** `select` público: todas las columnas de ajustes salvo las secretas (incluye las que se añadan). */
const PUBLIC_SELECT = Object.fromEntries(
  Object.values(Prisma.TenantSettingsScalarFieldEnum)
    .filter((field) => !SECRET_COLUMN.test(field))
    .map((field) => [field, true]),
) as Prisma.TenantSettingsSelect;

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async getOrCreateByTenant(tenantId: string) {
    const existing = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: PUBLIC_SELECT,
    });

    if (existing) return existing;

    return this.prisma.tenantSettings.create({
      data: TenantPrisma.createData(tenantId),
      select: PUBLIC_SELECT,
    });
  }

  async getAppearanceByTenant(tenantId: string) {
    const appearance = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: {
        brandColor: true,
        ctaColor: true,
      },
    });

    return (
      appearance ?? {
        brandColor: '#2575FF',
        ctaColor: '#2575FF',
      }
    );
  }

  /** Tarifa de MO por defecto como cadena decimal ("45.00"), o null si no hay. */
  async getLaborDefaultsByTenant(tenantId: string) {
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: { defaultLaborRate: true },
    });
    return {
      defaultLaborRate: settings?.defaultLaborRate
        ? settings.defaultLaborRate.toFixed(2)
        : null,
    };
  }

  async upsertByTenant(tenantId: string, dto: UpdateTenantSettingsDto) {
    const normalizedDto = {
      ...dto,
      ...(dto.brandColor !== undefined && {
        brandColor: dto.brandColor.toUpperCase(),
      }),
      ...(dto.ctaColor !== undefined && {
        ctaColor: dto.ctaColor.toUpperCase(),
      }),
    };

    if (normalizedDto.weeklySchedule !== undefined) {
      const schedule = validateWeeklySchedule(normalizedDto.weeklySchedule);
      normalizedDto.weeklySchedule = schedule;
      // Jornada global (para el calendario): primer inicio y último fin de la semana.
      const minutes = WEEKDAY_KEYS.flatMap((key) =>
        spansToMinutes(schedule[key]),
      );
      if (minutes.length > 0) {
        normalizedDto.workdayStartTime = minutesToHhmm(
          Math.min(...minutes.map((m) => m.start)),
        );
        normalizedDto.workdayEndTime = minutesToHhmm(
          Math.max(...minutes.map((m) => m.end)),
        );
      }
    }

    if (normalizedDto.timeZone !== undefined) {
      try {
        new Intl.DateTimeFormat('es-ES', { timeZone: normalizedDto.timeZone });
      } catch {
        throw new BadRequestException(
          `Zona horaria no válida: ${normalizedDto.timeZone}`,
        );
      }
    }

    if (
      normalizedDto.workdayStartTime != null ||
      normalizedDto.workdayEndTime != null
    ) {
      const current = await this.prisma.tenantSettings.findUnique({
        where: { tenantId },
        select: { workdayStartTime: true, workdayEndTime: true },
      });
      this.validateWorkdayRange(
        normalizedDto.workdayStartTime ?? current?.workdayStartTime ?? '08:00',
        normalizedDto.workdayEndTime ?? current?.workdayEndTime ?? '18:00',
      );
    }

    return this.prisma.tenantSettings.upsert({
      where: { tenantId },
      create: TenantPrisma.createData(tenantId, normalizedDto),
      update: normalizedDto,
      select: PUBLIC_SELECT,
    });
  }

  private validateWorkdayRange(startTime: string, endTime: string) {
    const startMinutes = this.toMinutes(startTime);
    const endMinutes = this.toMinutes(endTime);

    if (startMinutes >= endMinutes) {
      throw new BadRequestException(
        'La hora de inicio de la jornada debe ser anterior a la de fin',
      );
    }
  }

  private toMinutes(value: string) {
    const [hh, mm] = value.split(':').map((part) => Number(part));
    return hh * 60 + mm;
  }
}
