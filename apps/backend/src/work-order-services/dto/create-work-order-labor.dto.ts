import { Transform } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { WorkOrderServiceLaborStatus } from '@prisma/client';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

function transformDecimalInput(value: unknown) {
  // An absent key stays undefined (partial update: leave stored value untouched), while an
  // explicit null/empty string means "clear this field" and must reach the service as null.
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return String(value);
}

export class CreateWorkOrderLaborDto {
  @IsOptional()
  @IsString()
  serviceId?: string | null;

  /** Opcional: la M.O. es tiempo apuntado y puede no tener nombre (se guarda `''`). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  mechanicId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @IsOptional()
  @IsEnum(WorkOrderServiceLaborStatus)
  status?: WorkOrderServiceLaborStatus;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : undefined))
  tags?: string[];

  @IsOptional()
  @IsObject()
  tagColors?: Record<string, string>;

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

  @IsOptional()
  @Transform(({ value }) => transformDecimalInput(value))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  subtotalSnapshot?: string | null;
}
