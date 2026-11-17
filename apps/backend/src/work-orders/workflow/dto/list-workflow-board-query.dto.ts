import { Transform } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { WorkOrderPriority } from '@prisma/client';

function toArray(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined;
  if (Array.isArray(value)) return value;
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export class ListWorkflowBoardQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  /** Lista separada por comas (p. ej. HIGH,URGENT). */
  @IsOptional()
  @Transform(({ value }) => toArray(value))
  @IsArray()
  @IsEnum(WorkOrderPriority, { each: true })
  priority?: WorkOrderPriority[];

  @IsOptional()
  @IsUUID()
  mechanicId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  tag?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  onSite?: 'true' | 'false';

  @IsOptional()
  @IsIn(['true', 'false'])
  overdue?: 'true' | 'false';
}
