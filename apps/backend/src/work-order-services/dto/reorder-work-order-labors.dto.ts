import { IsArray, IsOptional, IsString } from 'class-validator';

export class ReorderWorkOrderLaborsDto {
  @IsOptional()
  @IsString()
  serviceId?: string | null;

  @IsArray()
  @IsString({ each: true })
  orderedIds: string[];
}
