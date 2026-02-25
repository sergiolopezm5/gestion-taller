import { WorkOrderStatus } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateWorkOrderColumnDto {
  @IsString()
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsEnum(WorkOrderStatus)
  mappedStatus?: WorkOrderStatus;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}
