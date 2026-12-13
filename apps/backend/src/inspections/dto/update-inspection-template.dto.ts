import { IsOptional, IsString, MaxLength } from 'class-validator';
import { NullableTrimmedString, TrimmedString } from './normalize-string';

export class UpdateInspectionTemplateDto {
  @IsOptional()
  @TrimmedString()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @NullableTrimmedString()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}
