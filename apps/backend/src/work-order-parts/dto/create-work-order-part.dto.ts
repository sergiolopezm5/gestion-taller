import { WorkOrderPartStockEffect } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

function transformDecimalInput(value: unknown) {
  // An absent key stays undefined (partial update: leave stored value untouched), while an
  // explicit null/empty string means "clear this field" and must reach the service as null.
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return String(value);
}

export class CreateWorkOrderPartDto {
  @IsOptional()
  @IsString()
  serviceId?: string | null;

  @IsOptional()
  @IsString()
  laborId?: string | null;

  @IsOptional()
  @IsString()
  inventoryItemId?: string | null;

  @IsOptional()
  @IsBoolean()
  isPlaceholder?: boolean;

  @ValidateIf((value: CreateWorkOrderPartDto) => value.isPlaceholder === true)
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

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nameSnapshot?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  referenceSnapshot?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  unit?: string | null;

  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  quantity: string;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  unitPriceSnapshot?: string | null;

  @IsOptional()
  @IsString()
  supplierIdSnapshot?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  costSnapshot?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  supplierDiscountSnapshotPercent?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  saleUnitPriceSnapshot?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  saleDiscountPercent?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  saleDiscountAmount?: string | null;

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  discountAmount?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : undefined))
  tags?: string[];

  @IsOptional()
  @IsObject()
  tagColors?: Record<string, string>;

  @IsOptional()
  @IsEnum(WorkOrderPartStockEffect)
  stockEffect?: WorkOrderPartStockEffect;
}
