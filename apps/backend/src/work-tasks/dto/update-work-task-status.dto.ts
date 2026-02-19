import { IsEnum } from 'class-validator';
import { WorkTaskStatus } from '@prisma/client';

export class UpdateWorkTaskStatusDto {
  @IsEnum(WorkTaskStatus)
  status: WorkTaskStatus;
}
