import { AiProvider } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class EstimateVehicleDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  brand?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  model?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1950)
  @Max(2100)
  year?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  engineType?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  fuelType?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  km?: number | null;
}

export class EstimateJobDto {
  /** Identificador del trabajo en el formulario (se devuelve tal cual). */
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  key!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @IsUUID()
  serviceTemplateId?: string;
}

export class EstimateRequestDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  vehicleId?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => EstimateVehicleDto)
  vehicle?: EstimateVehicleDto;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EstimateJobDto)
  jobs!: EstimateJobDto[];

  /** false = solo histórico (no llama a la IA). */
  @IsOptional()
  @IsBoolean()
  useAi?: boolean;
}

export class UpdateAiSettingsDto {
  @IsEnum(AiProvider)
  provider!: AiProvider;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  model?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(300)
  baseUrl?: string | null;

  /** undefined = no cambiar; null o "" = borrar; texto = nueva clave. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(400)
  apiKey?: string | null;
}
