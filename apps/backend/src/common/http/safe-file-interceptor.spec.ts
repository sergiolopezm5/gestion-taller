import {
  BadRequestException,
  HttpException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { multerErrorToHttp } from './safe-file-interceptor';

/** Un `MulterError` como los de multer 2.5 (sin importar multer: es dependencia de Nest). */
const multerError = (code: string, message = 'texto de multer') =>
  Object.assign(new Error(message), { name: 'MulterError', code });

describe('multerErrorToHttp (T-0039)', () => {
  it('LIMIT_FILE_SIZE → 413', () => {
    expect(multerErrorToHttp(multerError('LIMIT_FILE_SIZE'))).toBeInstanceOf(
      PayloadTooLargeException,
    );
  });

  it('"Unexpected file field" de multer ≥ 2.1 → 400 "Unexpected field" (antes daba 500)', () => {
    const out = multerErrorToHttp(
      multerError('LIMIT_UNEXPECTED_FILE', 'Unexpected file field'),
    ) as HttpException;
    expect(out).toBeInstanceOf(BadRequestException);
    expect((out.getResponse() as any).message).toBe('Unexpected field');
  });

  it.each([
    'LIMIT_FIELD_NESTING',
    'LIMIT_FIELD_ARRAY_INDEX',
    'STREAM_DESTROYED',
    'INVALID_FIELD_NAME',
    'CODIGO_FUTURO',
  ])('código nuevo o desconocido %s → 400, nunca 500', (code) => {
    const out = multerErrorToHttp(multerError(code)) as HttpException;
    expect(out).toBeInstanceOf(BadRequestException);
    expect(out.getStatus()).toBe(400);
  });

  it('no toca lo que no es un MulterError', () => {
    const http = new BadRequestException('x');
    const plain = new Error('otro');
    expect(multerErrorToHttp(http)).toBe(http);
    expect(multerErrorToHttp(plain)).toBe(plain);
    expect(multerErrorToHttp(undefined)).toBeUndefined();
  });
});
