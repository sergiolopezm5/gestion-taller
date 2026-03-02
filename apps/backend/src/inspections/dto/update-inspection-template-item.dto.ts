import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { NullableTrimmedString, TrimmedString } from './normalize-string';

export class UpdateInspectionTemplateItemDto {
  @IsOptional()
  @TrimmedString()
  @IsString()
  title?: string;

  @IsOptional()
  @NullableTrimmedString()
  @IsString()
  description?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;
}
