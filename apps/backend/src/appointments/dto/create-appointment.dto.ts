import {
  AppointmentStatus,
  EstimateSource,
  WorkOrderPriority,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { WorkSlotInputDto } from '../../work-slots/dto/work-slots.dto';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';

export class AppointmentJobInputDto {
  /** Trabajo que ya existía (al editar): conserva su planificación. */
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsString()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsInt()
  @Min(1)
  durationMinutes: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @IsOptional()
  @IsBoolean()
  requiresBay?: boolean;

  @IsOptional()
  @IsEnum(EstimateSource)
  estimateSource?: EstimateSource;

  @IsOptional()
  @IsIn(['high', 'medium', 'low'])
  estimateConfidence?: 'high' | 'medium' | 'low';

  /** Estimación aceptada (para medir la precisión). */
  @IsOptional()
  @IsUUID()
  estimateId?: string;
}

export class CreateAppointmentDto {
  @IsOptional()
  @IsString()
  sourceCalendarEventId?: string;

  /** Cita de continuación de una OT existente (p. ej. reparación tras la diagnosis). */
  @IsOptional()
  @IsUUID()
  workOrderId?: string;

  /**
   * Inicio del slot principal cuando no se envían `slots` (compatibilidad):
   * se crea un único slot con la duración total de los trabajos.
   */
  @IsOptional()
  @IsDateString()
  startAt?: string;

  /** Día sin hora ('AAAA-MM-DD'): alternativa a `startAt` cuando no se envían `slots`. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduledDate debe tener formato AAAA-MM-DD',
  })
  scheduledDate?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsString()
  customerId?: string | null;

  @IsOptional()
  @IsString()
  vehicleId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerContactName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  customerContactPhone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  vehiclePlateText?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  @IsSingleLineText()
  vehicleBrandText?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  @IsSingleLineText()
  vehicleModelText?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AppointmentJobInputDto)
  jobs: AppointmentJobInputDto[];

  /** Franjas de trabajo. La primera es el slot principal (llegada del vehículo). */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => WorkSlotInputDto)
  slots?: WorkSlotInputDto[];
}

export class ReceiveAppointmentPlanningDto {
  @IsOptional()
  @IsEnum(WorkOrderPriority)
  priority?: WorkOrderPriority;

  @IsOptional()
  @IsDateString()
  promisedAt?: string | null;
}

/** "En otra visita": pasar estos trabajos a una cita nueva, sin fecha. */
export class SplitAppointmentJobsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  jobIds: string[];
}
