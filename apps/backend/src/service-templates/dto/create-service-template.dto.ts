import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** Longitud máxima del nombre de plantilla (también la usa el duplicado). */
export const SERVICE_TEMPLATE_NAME_MAX = 200;

export class CreateServiceTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(SERVICE_TEMPLATE_NAME_MAX)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}
