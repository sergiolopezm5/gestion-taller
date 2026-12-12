import { IsInt, IsOptional, IsString, Min, MaxLength } from 'class-validator';

export class UpdateInventoryCategoryDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}
