import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { WorkSlotWaitingReason } from '@prisma/client';

export class WorkSlotInputDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label!: string;

  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(24 * 60)
  durationMinutes!: number;

  /** null o ausente = pendiente de planificar. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  startAt?: string | null;

  /**
   * Día sin hora ('AAAA-MM-DD'). Excluye startAt, autoPlace y bayId (la visita
   * no ocupa hueco ni elevador). Al editar, `scheduledDate` quita la hora.
   */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduledDate debe tener formato AAAA-MM-DD',
  })
  scheduledDate?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  mechanicId?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  bayId?: string | null;

  @IsOptional()
  @IsBoolean()
  requiresBay?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  /** Sin startAt: colocar en el primer hueco libre. */
  @IsOptional()
  @IsBoolean()
  autoPlace?: boolean;
}

export class CreateWorkSlotDto extends WorkSlotInputDto {
  @IsOptional()
  @IsUUID()
  workOrderId?: string;

  @IsOptional()
  @IsUUID()
  appointmentId?: string;

  /**
   * Trabajos que cubre (servicios de la OT o trabajos de la cita). Se sacan de
   * la visita en la que estuvieran. Vacío: la OT o cita entera (visita general).
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  jobIds?: string[];
}

export class UpdateWorkSlotDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(24 * 60)
  durationMinutes?: number;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  startAt?: string | null;

  /**
   * Día sin hora ('AAAA-MM-DD'): quita la hora y el elevador. `null` borra el
   * día (la visita queda sin fecha salvo que se envíe `startAt`).
   */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduledDate debe tener formato AAAA-MM-DD',
  })
  scheduledDate?: string | null;

  /** Fin explícito (p. ej. al redimensionar en el calendario). */
  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  mechanicId?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  bayId?: string | null;

  @IsOptional()
  @IsBoolean()
  requiresBay?: boolean;

  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class UnscheduleWorkSlotDto {
  @IsOptional()
  @IsEnum(WorkSlotWaitingReason)
  waitingReason?: WorkSlotWaitingReason;
}

export class WorkSlotRangeQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'from debe tener formato AAAA-MM-DD',
  })
  from!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'to debe tener formato AAAA-MM-DD',
  })
  to!: string;
}

/** Una visita en una sincronización completa (con `id` si ya existe). */
export class SlotSyncItemDto extends WorkSlotInputDto {
  @IsOptional()
  @IsUUID()
  id?: string;
}

export class SyncWorkSlotsDto {
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SlotSyncItemDto)
  slots!: SlotSyncItemDto[];
}
