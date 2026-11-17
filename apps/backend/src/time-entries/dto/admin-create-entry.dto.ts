import { IsDateString, IsOptional, IsString, IsUUID } from 'class-validator';

export class AdminCreateEntryDto {
  @IsUUID()
  userId: string;

  @IsUUID()
  workOrderId: string;

  @IsUUID()
  workOrderServiceId: string;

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
  notes?: string;
}
