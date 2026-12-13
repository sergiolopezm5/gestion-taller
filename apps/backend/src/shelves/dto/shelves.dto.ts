import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { StagingKitStatus } from '@prisma/client';

export class CreateShelfDto {
  @IsString()
  @MaxLength(40)
  code!: string;
}

export class UpdateShelfDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AssignShelfDto {
  @IsUUID()
  stagingSlotId!: string;

  @IsOptional()
  @IsEnum(StagingKitStatus)
  kitStatus?: StagingKitStatus;

  /** Si la estantería la ocupa otra OT, se le quita (la otra OT se queda sin estantería). */
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

export class UpdateShelfAssignmentDto {
  @IsOptional()
  @IsEnum(StagingKitStatus)
  kitStatus?: StagingKitStatus;

  @IsOptional()
  @IsBoolean()
  needsReview?: boolean;
}

export class ShelfPickupNoteDto {
  @IsString()
  @MaxLength(500)
  note!: string;
}
