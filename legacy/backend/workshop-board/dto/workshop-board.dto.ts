import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { StagingKitStatus } from '@prisma/client';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class WorkshopBoardQueryDto {
  @Matches(DATE_PATTERN, { message: 'date must use YYYY-MM-DD' })
  date!: string;
}

export class WorkshopBoardQueueDto {
  @IsUUID()
  mechanicId!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  laborIds!: string[];
}

export class UpdateWorkshopPlanDto {
  @Matches(DATE_PATTERN, { message: 'date must use YYYY-MM-DD' })
  date!: string;

  @IsInt()
  @Min(0)
  expectedRevision!: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkshopBoardQueueDto)
  queues!: WorkshopBoardQueueDto[];
}

export class CreateStagingSlotDto {
  @IsString()
  @MaxLength(40)
  code!: string;
}

export class UpdateStagingSlotDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AssignStagingSlotDto {
  @IsUUID()
  stagingSlotId!: string;

  @IsOptional()
  @IsEnum(StagingKitStatus)
  kitStatus?: StagingKitStatus;
}

export class UpdateStagingAssignmentDto {
  @IsOptional()
  @IsEnum(StagingKitStatus)
  kitStatus?: StagingKitStatus;

  @IsOptional()
  @IsBoolean()
  needsReview?: boolean;
}

export class StagingPickupNoteDto {
  @IsString()
  @MaxLength(500)
  note!: string;
}
