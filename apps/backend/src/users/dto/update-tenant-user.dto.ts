import { Role } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class UpdateTenantUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  /** Recibe trabajo en la agenda y cuenta para la capacidad del taller. */
  @IsOptional()
  @IsBoolean()
  isSchedulable?: boolean;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: 'El color debe tener formato #RRGGBB',
  })
  calendarColor?: string | null;

  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(100)
  productivityPercent?: number;

  /** Horario propio por día ISO; null = horario del taller. */
  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsObject()
  weeklySchedule?: Record<string, Array<{ start: string; end: string }>> | null;
}
