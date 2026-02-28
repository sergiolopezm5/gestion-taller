import { IsOptional, IsString } from 'class-validator';

export class UpdateServiceTemplateDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;
}
