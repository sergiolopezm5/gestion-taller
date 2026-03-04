import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class UpdateInventorySubcategoryDto {
  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}
