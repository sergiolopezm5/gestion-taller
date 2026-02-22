import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import { HHMM_REGEX, DATE_ONLY_REGEX } from '../schedule-time.util';

export class BulkUpsertSlotsDto {
  @Matches(DATE_ONLY_REGEX, { message: 'from must be in YYYY-MM-DD format' })
  from: string;

  @Matches(DATE_ONLY_REGEX, { message: 'to must be in YYYY-MM-DD format' })
  to: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  weekdays: number[];

  @Matches(HHMM_REGEX, { message: 'startTime must be in HH:MM format' })
  startTime: string;

  @Matches(HHMM_REGEX, { message: 'endTime must be in HH:MM format' })
  endTime: string;

  @IsInt()
  @Min(1)
  slotMinutes: number;

  @IsInt()
  @Min(1)
  capacityPerSlotMinutes: number;

  @IsOptional()
  @IsString()
  resourceId?: string;
}

