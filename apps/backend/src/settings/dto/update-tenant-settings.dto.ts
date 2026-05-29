import { AgendaMode, CapacityMode } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export class UpdateTenantSettingsDto {
  @IsOptional()
  @Matches(HHMM_REGEX, { message: 'workdayStartTime must be in HH:MM format' })
  workdayStartTime?: string;

  @IsOptional()
  @Matches(HHMM_REGEX, { message: 'workdayEndTime must be in HH:MM format' })
  workdayEndTime?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  slotMinutes?: number;

  @IsOptional()
  @IsEnum(AgendaMode)
  agendaMode?: AgendaMode;

  @IsOptional()
  @IsEnum(CapacityMode)
  capacityMode?: CapacityMode;

  @IsOptional()
  @IsInt()
  @Min(1)
  defaultDailyCapacityMinutes?: number | null;

  @IsOptional()
  @IsBoolean()
  trackInventory?: boolean;

  @IsOptional()
  @IsBoolean()
  allowNegativeStock?: boolean;

  // Datos de empresa
  @IsOptional()
  @IsString()
  companyName?: string;

  @IsOptional()
  @IsString()
  companyCif?: string;

  @IsOptional()
  @IsString()
  companyAddress?: string;

  @IsOptional()
  @IsString()
  companyCity?: string;

  @IsOptional()
  @IsString()
  companyPostalCode?: string;

  @IsOptional()
  @IsString()
  companyProvince?: string;

  @IsOptional()
  @IsString()
  companyPhone?: string;

  @IsOptional()
  @IsString()
  companyEmail?: string;

  @IsOptional()
  @IsString()
  companyLogoUrl?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  defaultIvaPercent?: number;

  @IsOptional()
  @IsString()
  invoiceFooterText?: string;

  // El ADMIN del taller puede activar/desactivar (solo si plateLookupAllowed=true en DB)
  @IsOptional()
  @IsBoolean()
  plateLookupEnabled?: boolean;
}
