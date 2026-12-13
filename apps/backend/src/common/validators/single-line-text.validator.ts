import { Matches, ValidationOptions } from 'class-validator';

/**
 * Texto de una sola línea y sin caracteres de control (`\p{Cc}`: `\r`, `\n`, tabulador, NUL, DEL,
 * C1…). Para textos cortos que se pintan en listas, tarjetas, la TV o un PDF.
 */
export const SINGLE_LINE_TEXT = /^\P{Cc}*$/u;

export function IsSingleLineText(validationOptions?: ValidationOptions) {
  return Matches(SINGLE_LINE_TEXT, {
    message: '$property no admite saltos de línea ni caracteres de control',
    ...validationOptions,
  });
}
