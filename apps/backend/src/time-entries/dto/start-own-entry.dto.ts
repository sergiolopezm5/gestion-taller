import { IsOptional, IsString, IsUUID } from 'class-validator';

export class StartOwnEntryDto {
  @IsUUID()
  workOrderId: string;

  @IsUUID()
  workOrderServiceId: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
