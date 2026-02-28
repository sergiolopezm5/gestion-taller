import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateServiceTemplateDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  description?: string | null;
}
