import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { WorkOrderPriority } from '@prisma/client';
import { WorkOrderConsentSignatureDto } from './work-order-consent-signature.dto';

export class CreateWorkOrderServiceInputDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  estimatedMinutes: number;
}

export class CreateWorkOrderDto {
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
  customerContactName?: string | null;

  @IsOptional()
  @IsString()
  customerContactPhone?: string | null;

  @IsOptional()
  @IsString()
  vehiclePlateText?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  vehicleBrandText?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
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
  notes?: string | null;

  @IsOptional()
  @IsEnum(WorkOrderPriority)
  priority?: WorkOrderPriority;

  @IsOptional()
  @IsDateString()
  promisedAt?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateWorkOrderServiceInputDto)
  services?: CreateWorkOrderServiceInputDto[];

  @IsOptional()
  @IsBoolean()
  consentGiven?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => WorkOrderConsentSignatureDto)
  consentSignature?: WorkOrderConsentSignatureDto;
}
