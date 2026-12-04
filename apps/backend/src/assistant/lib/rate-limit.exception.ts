import { HttpException, HttpStatus } from '@nestjs/common';

export type RateLimitReason =
  | 'IN_FLIGHT'
  | 'USER_MINUTE'
  | 'USER_DAY'
  | 'TENANT_DAY'
  | 'LOOKUP_MINUTE';

export const RATE_LIMIT_MESSAGES: Record<RateLimitReason, string> = {
  IN_FLIGHT:
    'Ya hay una petición del asistente en curso. Espera a que termine.',
  USER_MINUTE: 'Demasiadas peticiones al asistente. Espera un momento.',
  USER_DAY: 'Has alcanzado el límite diario del asistente.',
  TENANT_DAY: 'El taller ha alcanzado el límite diario del asistente.',
  LOOKUP_MINUTE: 'Demasiadas búsquedas del asistente. Espera un momento.',
};

/** 429 del limitador. `AssistantErrorsFilter` le añade la cabecera `Retry-After`. */
export class AssistantRateLimitException extends HttpException {
  constructor(
    readonly reason: RateLimitReason,
    readonly retryAfterSeconds: number,
  ) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: RATE_LIMIT_MESSAGES[reason],
        retryAfterSeconds,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
