import { IsOptional, IsString } from 'class-validator';

export class SaveServiceAsTemplateDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;
}
