import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { WorkOrderPriority } from '@prisma/client';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';

export class UpdateWorkOrderDto {
  /** Título de la OT. Vacío o null lo quita. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string | null;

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
  @Type(() => Number)
  @IsInt()
  @Min(0)
  km?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  fuelLevel?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @IsEnum(WorkOrderPriority)
  priority?: WorkOrderPriority;

  /** Fecha y hora prometida al cliente (ISO). null la elimina. */
  @IsOptional()
  @IsDateString()
  promisedAt?: string | null;
}
