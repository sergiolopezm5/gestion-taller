import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { WorkOrderStatus } from '@prisma/client';

export class UpdateWorkOrderStatusDto {
  @IsEnum(WorkOrderStatus)
  status: WorkOrderStatus;

  /** Estado que el cliente cree que tiene la OT (evita pisar cambios concurrentes). */
  @IsOptional()
  @IsEnum(WorkOrderStatus)
  expectedFromStatus?: WorkOrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  /** Transición fuera del flujo habitual. Solo administradores. */
  @IsOptional()
  @IsBoolean()
  force?: boolean;

  /** Desde dónde se hizo el cambio (para el historial). */
  @IsOptional()
  @IsIn(['MANUAL', 'BOARD'])
  source?: 'MANUAL' | 'BOARD';
}
