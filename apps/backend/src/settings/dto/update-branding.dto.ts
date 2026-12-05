import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** `PATCH /settings/branding`. Sin espacios sobrantes; vacío → `null` (el nombre corto se deriva). */
export class UpdateBrandingDto {
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @IsString({ message: 'El nombre corto debe ser texto' })
  @MaxLength(12, { message: 'El nombre corto no puede pasar de 12 caracteres' })
  @Matches(/^[^\p{Cc}\p{Cf}]*$/u, {
    message: 'El nombre corto no puede llevar caracteres de control',
  })
  appShortName?: string | null;
}
