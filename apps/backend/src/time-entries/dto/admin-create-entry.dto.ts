import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class AdminCreateEntryDto {
  @IsUUID()
  userId: string;

  @IsUUID()
  workOrderId: string;

  /** Opcional: sin él se usa el servicio de la M.O. o, si no, el principal de la OT. */
  @IsOptional()
  @IsUUID()
  workOrderServiceId?: string;

  @IsOptional()
  @IsUUID()
  workOrderServiceLaborId?: string;

  @IsDateString()
  startedAt: string;

  @IsOptional()
  @IsDateString()
  finishedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
