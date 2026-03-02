import { IsIn, IsOptional } from 'class-validator';

export class ListInspectionTemplatesQueryDto {
  @IsOptional()
  @IsIn(['true', 'false', 'all'])
  archived?: 'true' | 'false' | 'all';
}
