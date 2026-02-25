import { WorkflowViewMode } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateWorkflowUiPrefsDto {
  @IsOptional()
  @IsEnum(WorkflowViewMode)
  workflowViewMode?: WorkflowViewMode;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  workflowListVisibleColumns?: string[];
}
