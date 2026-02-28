import { Transform } from 'class-transformer';
import { IsArray, IsOptional, IsString } from 'class-validator';

function normalizeNullableString(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const normalized = String(value).trim();
  return normalized === '' ? null : normalized;
}

export class ReorderWorkOrderPartsDto {
  @IsOptional()
  @Transform(({ value }) => normalizeNullableString(value))
  @IsString()
  serviceId?: string | null;

  @IsArray()
  @IsString({ each: true })
  orderedIds: string[];
}
