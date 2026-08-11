import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export enum DashboardRangeDto {
  TODAY = 'today',
  SEVEN_DAYS = '7d',
  THIRTY_DAYS = '30d',
}

export class GetDashboardDataQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  widgetIds?: string;

  @IsOptional()
  @IsEnum(DashboardRangeDto)
  range?: DashboardRangeDto;
}
