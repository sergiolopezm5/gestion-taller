import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches } from 'class-validator';

const DECIMAL_INPUT_REGEX = /^-?\d+(\.\d+)?$/;

export class AdjustInventoryDto {
  @Transform(({ value }) => (value === null || value === undefined ? value : String(value)))
  @IsString()
  @Matches(DECIMAL_INPUT_REGEX)
  delta: string;

  @IsOptional()
  @IsString()
  note?: string;
}
