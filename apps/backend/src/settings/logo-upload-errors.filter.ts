import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { MSG_LOGO_TOO_LARGE } from './lib/logo';
import { LogoRetryAfterException } from './lib/rate-limiters';

interface HttpResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
}

/** Textos en inglés con los que Nest traduce los límites de multer. */
const MULTER_BAD_REQUEST =
  /^(Too many|Unexpected field|Field |Multipart|Unexpected end)/i;

export const MSG_LOGO_BAD_UPLOAD =
  'Sube solo el fichero del logo, en el campo «logo»';

/**
 * Errores de `PUT /settings/logo` en español: el límite de tamaño de multer (413) y sus errores
 * de formato del multipart (400) llegan con textos en inglés, y el 429 y el 503 añaden `Retry-After`.
 */
@Catch(HttpException)
export class LogoUploadErrorsFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<HttpResponse>();
    const status = exception.getStatus();
    if (exception instanceof LogoRetryAfterException) {
      response.setHeader('Retry-After', String(exception.retryAfterSeconds));
      response.setHeader('Cache-Control', 'no-store');
      response.status(status).json(exception.getResponse());
      return;
    }
    const body = exception.getResponse();
    const text =
      typeof body === 'string'
        ? body
        : ((body as { message?: unknown }).message ?? '');
    if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
      response.status(status).json({
        statusCode: status,
        message: MSG_LOGO_TOO_LARGE,
        error: 'Payload Too Large',
      });
      return;
    }
    if (
      status === HttpStatus.BAD_REQUEST &&
      typeof text === 'string' &&
      MULTER_BAD_REQUEST.test(text)
    ) {
      response.status(status).json({
        statusCode: status,
        message: MSG_LOGO_BAD_UPLOAD,
        error: 'Bad Request',
      });
      return;
    }
    response
      .status(status)
      .json(
        typeof body === 'string' ? { statusCode: status, message: body } : body,
      );
  }
}
