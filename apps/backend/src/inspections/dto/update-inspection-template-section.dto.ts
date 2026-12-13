import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min, MaxLength } from 'class-validator';
import { NullableTrimmedString, TrimmedString } from './normalize-string';

export class UpdateInspectionTemplateSectionDto {
  @IsOptional()
  @TrimmedString()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @NullableTrimmedString()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;
}
