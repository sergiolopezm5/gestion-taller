import { IsOptional, IsString } from 'class-validator';
import { NullableTrimmedString } from './normalize-string';

export class UpdateWorkOrderInspectionDto {
  @IsOptional()
  @NullableTrimmedString()
  @IsString()
  note?: string | null;

  @IsOptional()
  @NullableTrimmedString()
  @IsString()
  internalNote?: string | null;
}
