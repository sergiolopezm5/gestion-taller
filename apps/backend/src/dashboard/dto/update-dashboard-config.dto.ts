import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export enum DashboardWidgetSizeDto {
  S = 'S',
  M = 'M',
  L = 'L',
}

export class DashboardLayoutItemDto {
  @IsString()
  @MaxLength(80)
  widgetId: string;

  @IsBoolean()
  visible: boolean;

  @IsInt()
  @Min(0)
  @Max(1000)
  order: number;

  @IsEnum(DashboardWidgetSizeDto)
  size: DashboardWidgetSizeDto;
}

export class DashboardLayoutDto {
  @IsInt()
  @Min(1)
  @Max(10)
  version: number;

  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => DashboardLayoutItemDto)
  items: DashboardLayoutItemDto[];
}

export class UpdateDashboardConfigDto {
  @ValidateNested()
  @Type(() => DashboardLayoutDto)
  layout: DashboardLayoutDto;
}
