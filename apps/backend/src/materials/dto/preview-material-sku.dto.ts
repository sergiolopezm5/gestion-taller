import { IsEnum, IsOptional, IsString } from 'class-validator';
import { MaterialTypeDto } from './create-material.dto';

export class PreviewMaterialSkuDto {
  @IsOptional()
  @IsEnum(MaterialTypeDto)
  type?: MaterialTypeDto;

  @IsOptional()
  @IsString()
  brand?: string;

  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @IsOptional()
  @IsString()
  subcategoryId?: string | null;
}
