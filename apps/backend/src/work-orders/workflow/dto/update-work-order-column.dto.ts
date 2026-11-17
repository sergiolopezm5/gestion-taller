import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateWorkOrderColumnDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  /** Oculta la columna del tablero (las OTs siguen en la vista Lista). */
  @IsOptional()
  @IsBoolean()
  isArchived?: boolean;
}

export class ReorderWorkOrderColumnsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  columnIds: string[];
}
