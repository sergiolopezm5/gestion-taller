import { IsArray, IsString } from 'class-validator';

export class ReorderWorkOrderServiceLaborsDto {
  @IsArray()
  @IsString({ each: true })
  orderedIds: string[];
}
