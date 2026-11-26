import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MaxPasswordBytes } from '../../common/validators/max-bytes';

export const MIN_PASSWORD_LENGTH = 12;

export class LoginDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @IsNotEmpty()
  @MaxPasswordBytes()
  password: string;
}

export class TotpDto {
  @IsOptional()
  @Matches(/^\d{6}$/)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  recoveryCode?: string;
}

export class CodeDto {
  @Matches(/^\d{6}$/)
  code: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxPasswordBytes()
  currentPassword: string;

  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH)
  @MaxPasswordBytes()
  newPassword: string;
}
