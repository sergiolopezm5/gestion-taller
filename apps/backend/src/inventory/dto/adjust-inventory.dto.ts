import { IsInt, IsOptional, IsString, NotEquals } from 'class-validator';

export class AdjustInventoryDto {
  @IsInt()
  @NotEquals(0)
  delta: number;

  @IsOptional()
  @IsString()
  note?: string;
}
