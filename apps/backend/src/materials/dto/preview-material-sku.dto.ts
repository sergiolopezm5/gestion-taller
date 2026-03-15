import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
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

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  tireWidth?: number | null;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  tireProfile?: number | null;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  tireRim?: number | null;
}
