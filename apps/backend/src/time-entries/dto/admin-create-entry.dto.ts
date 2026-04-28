import { IsDateString, IsOptional, IsString, IsUUID } from 'class-validator';

export class AdminCreateEntryDto {
  @IsUUID()
  userId: string;

  @IsUUID()
  workOrderId: string;

  @IsOptional()
  @IsUUID()
  workOrderServiceId?: string;

  @IsDateString()
  startedAt: string;

  @IsOptional()
  @IsDateString()
  finishedAt?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
