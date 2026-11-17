import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class MoveWorkOrderWorkflowDto {
  @IsString()
  workOrderId: string;

  @IsString()
  toColumnId: string;

  /** Columna (estado) en la que el cliente veía la OT. Evita pisar cambios concurrentes. */
  @IsOptional()
  @IsString()
  fromColumnId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  /** Transición fuera del flujo habitual (solo administradores). */
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}
