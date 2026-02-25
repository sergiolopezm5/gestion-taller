import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ListWorkflowBoardQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}
