import { IsString } from 'class-validator';
import { TrimmedString } from './normalize-string';

export class ApplyInspectionTemplateDto {
  @TrimmedString()
  @IsString()
  templateId: string;
}
