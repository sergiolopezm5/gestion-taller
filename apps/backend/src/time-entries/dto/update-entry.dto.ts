import { IsDateString, IsOptional, IsString, IsUUID } from 'class-validator';

export class UpdateEntryDto {
  @IsOptional()
  @IsUUID()
  workOrderServiceId?: string | null;

  @IsOptional()
  @IsUUID()
  workOrderServiceLaborId?: string | null;

  @IsOptional()
  @IsDateString()
  startedAt?: string;

  @IsOptional()
  @IsDateString()
  finishedAt?: string | null;

  @IsOptional()
  @IsString()
  notes?: string | null;
}
