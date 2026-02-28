import { IsIn, IsOptional } from 'class-validator';

export class ListServiceTemplatesQueryDto {
  @IsOptional()
  @IsIn(['true', 'false', 'all'])
  archived?: 'true' | 'false' | 'all';
}
