import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MaxLength(128)
  password: string;

  /** «Recordarme»: la sesión dura SESSION_REMEMBER_TTL en vez de cerrarse con el navegador. */
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;

  /** La declara el cliente (PWA instalada): solo alarga su propia sesión (SESSION_APP_TTL). */
  @IsOptional()
  @IsBoolean()
  isApp?: boolean;
}
