import { AgendaEventType } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class UpdateAgendaEventDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsBoolean()
  allDay?: boolean;

  @IsOptional()
  @IsEnum(AgendaEventType)
  eventType?: AgendaEventType;

  @IsOptional()
  @IsBoolean()
  blocksCapacity?: boolean;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(40)
  color?: string | null;

  /** Ausencia de un mecánico concreto (solo bloquea su capacidad). */
  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsUUID()
  userId?: string | null;

  /** Elevador o puesto fuera de servicio. */
  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsUUID()
  bayId?: string | null;
}
