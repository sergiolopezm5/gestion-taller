import { AgendaMode, BreakPolicy, CapacityMode } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export class UpdateTenantSettingsDto {
  @IsOptional()
  @Matches(HHMM_REGEX, { message: 'Formato HH:MM' })
  workdayStartTime?: string;

  @IsOptional()
  @Matches(HHMM_REGEX, { message: 'Formato HH:MM' })
  workdayEndTime?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(60)
  slotMinutes?: number;

  /** Horario por día ISO (1=lunes): { "1": [{ "start": "08:00", "end": "13:00" }], … } */
  @IsOptional()
  @IsObject()
  weeklySchedule?: Record<string, Array<{ start: string; end: string }>>;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  parallelCapacity?: number;

  @IsOptional()
  @IsBoolean()
  autoPlanEnabled?: boolean;

  /** Qué hace la colocación automática con un trabajo que no cabe antes de un descanso. */
  @IsOptional()
  @IsEnum(BreakPolicy)
  breakPolicy?: BreakPolicy;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  boardHideClosedAfterDays?: number;

  @IsOptional()
  @IsBoolean()
  tvShowCustomerName?: boolean;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  tvRotationSeconds?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timeZone?: string;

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

  @IsOptional()
  @Matches(HEX_COLOR_REGEX, { message: 'Color no válido (#RRGGBB)' })
  brandColor?: string;

  @IsOptional()
  @Matches(HEX_COLOR_REGEX, { message: 'Color no válido (#RRGGBB)' })
  ctaColor?: string;

  // Datos de empresa
  @IsOptional()
  @IsString()
  @MaxLength(200)
  companyName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  companyCif?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  companyAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  companyCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  companyPostalCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  companyProvince?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  companyPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  companyEmail?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  defaultIvaPercent?: number;

  /** Tarifa de mano de obra por defecto (€/h); null la quita. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999.99)
  defaultLaborRate?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  invoiceFooterText?: string;

  // El ADMIN del taller puede activar/desactivar (solo si plateLookupAllowed=true en DB)
  @IsOptional()
  @IsBoolean()
  plateLookupEnabled?: boolean;

  // Fluidos y capacidades por matrícula (T-0071): el ADMIN del taller activa o desactiva
  // (solo si fluidsLookupAllowed=true en DB, que lo fija el plan).
  @IsOptional()
  @IsBoolean()
  fluidsLookupEnabled?: boolean;
}
