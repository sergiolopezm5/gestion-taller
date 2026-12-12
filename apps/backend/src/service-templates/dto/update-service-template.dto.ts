import { IsOptional, IsString, MaxLength } from 'class-validator';
import { SERVICE_TEMPLATE_NAME_MAX } from './create-service-template.dto';

export class UpdateServiceTemplateDto {
  @IsOptional()
  @IsString()
  @MaxLength(SERVICE_TEMPLATE_NAME_MAX)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}
