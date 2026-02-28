import { IsString } from 'class-validator';

export class ApplyServiceTemplateDto {
  @IsString()
  templateId: string;
}
