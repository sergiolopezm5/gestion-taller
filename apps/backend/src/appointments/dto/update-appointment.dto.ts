import { AppointmentStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { SlotSyncItemDto } from '../../work-slots/dto/work-slots.dto';
import { AppointmentJobInputDto } from './create-appointment.dto';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';

/** Datos de la cita y, opcionalmente, la lista completa de sus visitas. */
export class UpdateAppointmentDto {
  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  customerId?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  vehicleId?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(200)
  customerContactName?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(50)
  customerContactPhone?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(20)
  vehiclePlateText?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(60)
  @IsSingleLineText()
  vehicleBrandText?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(60)
  @IsSingleLineText()
  vehicleModelText?: string | null;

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
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AppointmentJobInputDto)
  jobs?: AppointmentJobInputDto[];

  /** Lista completa de visitas (con `id` las existentes). Si no llega, no se tocan. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SlotSyncItemDto)
  slots?: SlotSyncItemDto[];
}

export class UpdateAppointmentStatusDto {
  @IsEnum(AppointmentStatus)
  status: AppointmentStatus;
}
