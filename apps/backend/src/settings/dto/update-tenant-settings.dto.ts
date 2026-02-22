import { AgendaMode, CapacityMode } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  Matches,
  Min,
} from 'class-validator';

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export class UpdateTenantSettingsDto {
  @Matches(HHMM_REGEX, { message: 'workdayStartTime must be in HH:MM format' })
  workdayStartTime: string;

  @Matches(HHMM_REGEX, { message: 'workdayEndTime must be in HH:MM format' })
  workdayEndTime: string;

  @IsInt()
  @Min(1)
  slotMinutes: number;

  @IsEnum(AgendaMode)
  agendaMode: AgendaMode;

  @IsEnum(CapacityMode)
  capacityMode: CapacityMode;

  @IsOptional()
  @IsInt()
  @Min(1)
  defaultDailyCapacityMinutes?: number | null;

  @IsBoolean()
  trackInventory: boolean;

  @IsBoolean()
  allowNegativeStock: boolean;
}
