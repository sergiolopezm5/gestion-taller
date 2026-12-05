import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  STATUS_ALERT_MAX_MINUTES,
  STATUS_ALERT_MIN_MINUTES,
} from '../../lib/status-alert';

export class UpdateWorkOrderColumnDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  /** Oculta la columna del tablero (las OTs siguen en la vista Lista). */
  @IsOptional()
  @IsBoolean()
  isArchived?: boolean;

  /** Minutos en el estado para avisar; null quita el aviso. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'El aviso debe ser un número entero de minutos' })
  @Min(STATUS_ALERT_MIN_MINUTES, {
    message: `El aviso mínimo es de ${STATUS_ALERT_MIN_MINUTES} minutos`,
  })
  @Max(STATUS_ALERT_MAX_MINUTES, {
    message: `El aviso máximo es de ${STATUS_ALERT_MAX_MINUTES} minutos`,
  })
  alertAfterMinutes?: number | null;
}

export class ReorderWorkOrderColumnsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  columnIds: string[];
}
