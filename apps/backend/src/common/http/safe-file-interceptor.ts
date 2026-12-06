import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  mixin,
  NestInterceptor,
  PayloadTooLargeException,
  Type,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';

/**
 * Nest 10 traduce los errores de multer comparando el **texto** del mensaje. multer ≥ 2.1 cambió
 * algunos textos ("Unexpected field" → "Unexpected file field") y añadió códigos nuevos, que
 * llegaban sin traducir y daban 500 (T-0039, al subir multer por `pnpm audit`). Aquí se traducen
 * por el `code` del `MulterError`, que es estable. Los textos son los de Nest 10, para que los
 * filtros de cada ruta (logo, asistente) sigan reconociéndolos.
 */
const BAD_REQUEST_MESSAGES: Record<string, string> = {
  LIMIT_PART_COUNT: 'Too many parts',
  LIMIT_FILE_COUNT: 'Too many files',
  LIMIT_FIELD_KEY: 'Field name too long',
  LIMIT_FIELD_VALUE: 'Field value too long',
  LIMIT_FIELD_COUNT: 'Too many fields',
  LIMIT_UNEXPECTED_FILE: 'Unexpected field',
  MISSING_FIELD_NAME: 'Field name missing',
};
const GENERIC_BAD_REQUEST = 'Multipart: petición no válida';

export function multerErrorToHttp(error: unknown): unknown {
  if (
    !error ||
    typeof error !== 'object' ||
    (error as { name?: unknown }).name !== 'MulterError'
  ) {
    return error;
  }
  const code = (error as { code?: unknown }).code;
  if (code === 'LIMIT_FILE_SIZE') {
    return new PayloadTooLargeException('File too large');
  }
  return new BadRequestException(
    (typeof code === 'string' && BAD_REQUEST_MESSAGES[code]) ||
      GENERIC_BAD_REQUEST,
  );
}

/** `FileInterceptor` de Nest con los errores de multer traducidos por código (400/413, nunca 500). */
export function SafeFileInterceptor(
  fieldName: string,
  options?: MulterOptions,
): Type<NestInterceptor> {
  const Base = FileInterceptor(fieldName, options);
  class SafeFileInterceptorMixin extends Base {
    async intercept(context: ExecutionContext, next: CallHandler) {
      try {
        return await super.intercept(context, next);
      } catch (error) {
        throw multerErrorToHttp(error);
      }
    }
  }
  return mixin(SafeFileInterceptorMixin);
}
