import { IsOptional, IsString } from 'class-validator';

export class MoveWorkOrderWorkflowDto {
  @IsString()
  workOrderId: string;

  @IsString()
  toColumnId: string;

  @IsOptional()
  @IsString()
  fromColumnId?: string;
}
