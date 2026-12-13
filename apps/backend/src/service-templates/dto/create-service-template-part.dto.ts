import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
  MaxLength,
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

  // También se valida si llega sin ser placeholder, para que el límite no se salte (T-0060).
  @ValidateIf(
    (value: CreateServiceTemplatePartDto) =>
      value.isPlaceholder || value.placeholderLabel != null,
  )
  @IsString()
  @MaxLength(200)
  placeholderLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  placeholderCategory?: string | null;

  @IsOptional()
  @IsBoolean()
  placeholderRequired?: boolean;

  @IsString()
  @MaxLength(200)
  nameSnapshot: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  referenceSnapshot?: string | null;

  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  quantity: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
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
