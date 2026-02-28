import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

function transformDecimalInput(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  return String(value);
}

export class CreateServiceTemplatePartDto {
  @IsBoolean()
  isPlaceholder: boolean;

  @IsOptional()
  @IsString()
  inventoryItemId?: string | null;

  @ValidateIf((value: CreateServiceTemplatePartDto) => value.isPlaceholder)
  @IsString()
  placeholderLabel?: string;

  @IsOptional()
  @IsString()
  placeholderCategory?: string | null;

  @IsOptional()
  @IsBoolean()
  placeholderRequired?: boolean;

  @IsString()
  nameSnapshot: string;

  @IsOptional()
  @IsString()
  referenceSnapshot?: string | null;

  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  quantity: string;

  @IsOptional()
  @IsString()
  unit?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  unitPriceSnapshot?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  discountAmount?: string | null;
}
