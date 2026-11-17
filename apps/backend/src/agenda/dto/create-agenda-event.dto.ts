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

export class CreateAgendaEventDto {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsDateString()
  startAt: string;

  @IsDateString()
  endAt: string;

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
