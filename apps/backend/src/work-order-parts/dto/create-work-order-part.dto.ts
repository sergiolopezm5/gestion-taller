import { WorkOrderPartStockEffect } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

function transformDecimalInput(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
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
  @IsInt()
  @Min(0)
  position?: number;

  @IsOptional()
  @IsString()
  nameSnapshot?: string;

  @IsOptional()
  @IsString()
  referenceSnapshot?: string | null;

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
