import { IsIn, IsOptional } from 'class-validator';

export const MOVE_LINES_TARGETS = ['default', 'general'] as const;

export class DeleteWorkOrderServiceQueryDto {
  /**
   * Destino de la M.O. y el material del servicio borrado: `default` (servicio principal, valor por
   * defecto) o `general` («General de la OT», solo si tras borrar quedan 2 o más servicios).
   */
  @IsOptional()
  @IsIn(MOVE_LINES_TARGETS)
  moveLinesTo?: (typeof MOVE_LINES_TARGETS)[number];
}
