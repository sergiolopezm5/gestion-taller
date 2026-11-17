import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateIntegrationCalendarDto {
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  color?: string | null;
}
