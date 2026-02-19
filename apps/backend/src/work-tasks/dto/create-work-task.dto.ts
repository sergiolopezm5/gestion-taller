import { IsOptional, IsString } from 'class-validator';

export class CreateWorkTaskDto {
  @IsString()
  workOrderId: string;

  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsString()
  assignedUserId?: string;
}
