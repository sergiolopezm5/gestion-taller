import { IsInt, IsOptional, IsString, Min, MaxLength } from 'class-validator';

export class UpdateInventorySubcategoryDto {
  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}
