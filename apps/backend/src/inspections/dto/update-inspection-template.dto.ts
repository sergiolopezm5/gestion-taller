import { IsOptional, IsString } from 'class-validator';
import { NullableTrimmedString, TrimmedString } from './normalize-string';

export class UpdateInspectionTemplateDto {
  @IsOptional()
  @TrimmedString()
  @IsString()
  name?: string;

  @IsOptional()
  @NullableTrimmedString()
  @IsString()
  description?: string | null;
}
