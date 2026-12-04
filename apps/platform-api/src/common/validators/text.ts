import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  registerDecorator,
  ValidateIf,
  ValidationOptions,
} from 'class-validator';

/**
 * Invisibles o que alteran cómo se ve el texto (SEC-20): controles C1, anchura cero y marcas
 * de dirección (U+200B–U+200F), separadores U+2028/2029, overrides bidi (U+202A–U+202E),
 * aislamientos bidi (U+2066–U+2069) y BOM (U+FEFF).
 */
function isInvisibleOrBidi(code: number): boolean {
  return (
    (code >= 0x80 && code <= 0x9f) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x2028 && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/** Caracteres de control e invisibles (salvo tabulador y saltos de línea si `multiline`). */
export function hasControlChars(value: string, multiline = false): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    const isWhitespace = code === 9 || code === 10 || code === 13;
    if (
      (code < 32 && !(multiline && isWhitespace)) ||
      code === 127 ||
      isInvisibleOrBidi(code)
    ) {
      return true;
    }
  }
  return false;
}

export function NoControlChars(multiline = false, options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'noControlChars',
      target: target.constructor,
      propertyName,
      options: {
        message: `${propertyName} contiene caracteres no permitidos.`,
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value !== 'string' || !hasControlChars(value, multiline),
      },
    });
}

interface TextOptions {
  max: number;
  min?: number;
  /** Si se omite o llega vacío/null, no se valida (y '' pasa a null para poder borrar el campo). */
  optional?: boolean;
  /**
   * Obligatorio si llega, pero se puede omitir (PATCH de un campo no borrable, como `name`):
   * ausente no se valida; '' o null dan 400.
   */
  omittable?: boolean;
  multiline?: boolean;
}

/**
 * Texto plano de entrada no confiable (SEC-20): se recorta, tiene longitud acotada y no admite
 * caracteres de control. Nunca se interpreta como HTML.
 */
export function Text({
  max,
  min = 1,
  optional = false,
  omittable = false,
  multiline = false,
}: TextOptions) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => {
      if (typeof value !== 'string') return value;
      const trimmed = value.trim();
      return optional && trimmed === '' ? null : trimmed;
    }),
    ...(optional ? [IsOptional()] : []),
    ...(omittable
      ? [ValidateIf((_obj: object, value: unknown) => value !== undefined)]
      : []),
    IsString(),
    MinLength(min),
    MaxLength(max),
    NoControlChars(multiline),
  );
}

/** Email normalizado (recortado y en minúsculas). */
export function EmailText({ optional = false }: { optional?: boolean } = {}) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => {
      if (typeof value !== 'string') return value;
      const normalized = value.trim().toLowerCase();
      return optional && normalized === '' ? null : normalized;
    }),
    ...(optional ? [IsOptional()] : []),
    IsEmail(),
    MaxLength(254),
  );
}
