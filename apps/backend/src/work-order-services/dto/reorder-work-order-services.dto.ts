import { IsArray, IsString } from 'class-validator';

export class ReorderWorkOrderServicesDto {
  @IsArray()
  @IsString({ each: true })
  orderedIds: string[];
}
