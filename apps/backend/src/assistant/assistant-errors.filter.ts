import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  PayloadTooLargeException,
} from '@nestjs/common';
import { MSG_AUDIO_TOO_LARGE } from './lib/audio';
import { AssistantRateLimitException } from './lib/rate-limit.exception';

interface HttpResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
}

/**
 * Respuestas de las rutas del asistente que llevan audio o limitador:
 * - el límite de tamaño de multer (y un 413 del proveedor) llegan como `PayloadTooLargeException`
 *   con "File too large" o texto en inglés: se traducen al mensaje del spec;
 * - el 429 del limitador añade `Retry-After`.
 */
@Catch(PayloadTooLargeException, AssistantRateLimitException)
export class AssistantErrorsFilter implements ExceptionFilter {
  catch(
    exception: PayloadTooLargeException | AssistantRateLimitException,
    host: ArgumentsHost,
  ) {
    const response = host.switchToHttp().getResponse<HttpResponse>();
    if (exception instanceof AssistantRateLimitException) {
      response.setHeader('Retry-After', String(exception.retryAfterSeconds));
      response
        .status(HttpStatus.TOO_MANY_REQUESTS)
        .json(exception.getResponse());
      return;
    }
    response.status(HttpStatus.PAYLOAD_TOO_LARGE).json({
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      message: MSG_AUDIO_TOO_LARGE,
      error: 'Payload Too Large',
    });
  }
}
