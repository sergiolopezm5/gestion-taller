import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import { DATE_ONLY_REGEX } from '../schedule-time.util';

const PREFERENCE_VALUES = ['AM', 'PM', 'ANY'] as const;

export class GetAvailabilityQueryDto {
  @Matches(DATE_ONLY_REGEX, { message: 'date must be in YYYY-MM-DD format' })
  date: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  minutes: number;

  @IsOptional()
  @IsIn(PREFERENCE_VALUES)
  preference?: 'AM' | 'PM' | 'ANY';

  @IsOptional()
  @IsString()
  resourceId?: string;
}
