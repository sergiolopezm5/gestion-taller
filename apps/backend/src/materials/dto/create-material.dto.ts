import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Min,
  MaxLength,
} from 'class-validator';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

function transformDecimalInput(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  return String(value);
}

export enum MaterialTypeDto {
  STANDARD = 'STANDARD',
  TIRE = 'TIRE',
}

export enum TireSeasonDto {
  SUMMER = 'SUMMER',
  WINTER = 'WINTER',
  ALL_SEASON = 'ALL_SEASON',
}

export class CreateMaterialDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  sku?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  ean?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  manufacturerRef?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  brand: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  unit: string;

  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @IsOptional()
  @IsString()
  subcategoryId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsEnum(MaterialTypeDto)
  type?: MaterialTypeDto;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  salePriceBase?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  marginOverridePercent?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  taxOverridePercent?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  discountOverridePercent?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  discountOverrideAmount?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  minStockOverride?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  tireWidth?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  tireProfile?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  tireRim?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  tireLoadIndex?: number;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  tireSpeedIndex?: string;

  @IsOptional()
  @IsEnum(TireSeasonDto)
  tireSeason?: TireSeasonDto;

  @IsOptional()
  @IsBoolean()
  pendingNormalization?: boolean;
}
