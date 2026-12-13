import { Transform } from 'class-transformer';
import {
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

export class CreateServiceTemplateLaborDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedMinutes?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  billedMinutes?: number | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  rateSnapshot?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  discountPercent?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  discountAmount?: string | null;
}
