import { InspectionRating } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { NullableTrimmedString } from './normalize-string';

export class UpdateWorkOrderInspectionItemDto {
  @IsOptional()
  @IsEnum(InspectionRating)
  rating?: InspectionRating | null;

  @IsOptional()
  @NullableTrimmedString()
  @IsString()
  note?: string | null;

  @IsOptional()
  @NullableTrimmedString()
  @IsString()
  internalNote?: string | null;
}
