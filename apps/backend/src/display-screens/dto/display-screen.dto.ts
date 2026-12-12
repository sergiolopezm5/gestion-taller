import { DisplayScreenTheme } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateDisplayScreenDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;
}

export class UpdateDisplayScreenDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsEnum(DisplayScreenTheme)
  theme?: DisplayScreenTheme;

  /** Pulgadas de la TV; `null` lo borra. */
  @IsOptional()
  @IsInt()
  @Min(20)
  @Max(120)
  sizeInches?: number | null;
}
