import { HttpException, HttpStatus } from '@nestjs/common';

export const MSG_LOGIN_THROTTLED =
  'Demasiados intentos. Prueba de nuevo en unos minutos';

/** 429 del login, idéntico para cuenta existente, inexistente y bloqueo por IP. */
export class LoginThrottledException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: MSG_LOGIN_THROTTLED,
        retryAfterSeconds,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
