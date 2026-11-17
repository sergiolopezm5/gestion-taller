import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { BayType } from '@prisma/client';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CapacityDaysQueryDto {
  @Matches(DATE, { message: 'from debe tener formato AAAA-MM-DD' })
  from!: string;

  @Matches(DATE, { message: 'to debe tener formato AAAA-MM-DD' })
  to!: string;
}

export class CapacitySuggestQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(24 * 60)
  durationMinutes!: number;

  @IsOptional()
  @Matches(DATE, { message: 'fromDate debe tener formato AAAA-MM-DD' })
  fromDate?: string;

  @IsOptional()
  @IsUUID()
  mechanicId?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  requiresBay?: boolean;

  @IsOptional()
  @IsIn(['AM', 'PM', 'ANY'])
  preference?: 'AM' | 'PM' | 'ANY';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(62)
  horizonDays?: number;

  /** Ids de slot a ignorar, separados por comas. */
  @IsOptional()
  @IsString()
  excludeSlotIds?: string;
}

export class CapacityDayPlanQueryDto {
  @Matches(DATE, { message: 'date debe tener formato AAAA-MM-DD' })
  date!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(24 * 60)
  durationMinutes?: number;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  requiresBay?: boolean;

  @IsOptional()
  @IsUUID()
  mechanicId?: string;

  @IsOptional()
  @IsUUID()
  bayId?: string;

  /** Ids de slot a ignorar (el que se está editando), separados por comas. */
  @IsOptional()
  @IsString()
  excludeSlotIds?: string;
}

export class PlacementCheckItemDto {
  @IsString()
  @MaxLength(60)
  key!: string;

  @IsOptional()
  @IsUUID()
  slotId?: string;

  @IsDateString()
  startAt!: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(24 * 60)
  durationMinutes?: number;

  @IsOptional()
  @IsUUID()
  mechanicId?: string;

  @IsOptional()
  @IsUUID()
  bayId?: string;

  @IsOptional()
  @IsBoolean()
  requiresBay?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;
}

export class CheckPlacementsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PlacementCheckItemDto)
  items!: PlacementCheckItemDto[];

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  excludeSlotIds?: string[];
}

export class CreateBayDto {
  @IsString()
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsEnum(BayType)
  type?: BayType;
}

export class UpdateBayDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsEnum(BayType)
  type?: BayType;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}
