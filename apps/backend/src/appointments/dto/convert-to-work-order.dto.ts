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
  ValidateNested,
} from 'class-validator';
import { WorkOrderPriority } from '@prisma/client';
import { WorkOrderConsentSignatureDto } from '../../work-orders/dto/work-order-consent-signature.dto';

export class ConvertAppointmentToWorkOrderDto {
  /** Título de la OT nueva. Si no llega, se usa el título de la cita. */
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
  @ValidateNested()
  @Type(() => WorkOrderConsentSignatureDto)
  consentSignature?: WorkOrderConsentSignatureDto;

  @IsOptional()
  @IsEnum(WorkOrderPriority)
  priority?: WorkOrderPriority;

  /** Fecha y hora comprometida con el cliente. */
  @IsOptional()
  @IsDateString()
  promisedAt?: string | null;
}
