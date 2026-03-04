import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches } from 'class-validator';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

function transformDecimalInput(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  return String(value);
}

export class UpdateTenantInventorySettingsDto {
  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  defaultTaxPercent?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  defaultMarginPercent?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  defaultDiscountPercent?: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  defaultMinStock?: string;
}
