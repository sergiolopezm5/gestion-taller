import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class UpdateInventoryCategoryDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}
