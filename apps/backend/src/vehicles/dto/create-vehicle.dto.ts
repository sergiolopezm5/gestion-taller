import { FuelType } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateVehicleDto {
  @IsString()
  customerId: string;

  @IsString()
  @MinLength(4)
  @MaxLength(20)
  plate: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  brand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  model?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  vin?: string;

  @IsOptional()
  @IsInt()
  @Min(1886)
  year?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  color?: string;

  @IsOptional()
  @IsEnum(FuelType)
  fuelType?: FuelType;

  @IsOptional()
  @IsInt()
  @Min(1)
  engineCc?: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  engineType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsISO8601()
  itvExpiryDate?: string;

  @IsOptional()
  @IsISO8601()
  insuranceExpiryDate?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  currentKm?: number;
}
