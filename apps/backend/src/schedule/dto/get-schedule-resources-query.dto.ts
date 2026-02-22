import { IsEnum, IsOptional } from 'class-validator';
import { ScheduleResourceType } from '@prisma/client';

export class GetScheduleResourcesQueryDto {
  @IsOptional()
  @IsEnum(ScheduleResourceType)
  type?: ScheduleResourceType;
}

