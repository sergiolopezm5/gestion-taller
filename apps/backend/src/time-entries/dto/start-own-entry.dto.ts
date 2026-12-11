import { IsOptional, IsString, IsUUID } from 'class-validator';

export class StartOwnEntryDto {
  @IsUUID()
  workOrderId: string;

  /** Opcional: sin él se usa el servicio de la M.O. o, si no, el principal de la OT. */
  @IsOptional()
  @IsUUID()
  workOrderServiceId?: string;

  @IsOptional()
  @IsUUID()
  workOrderServiceLaborId?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
