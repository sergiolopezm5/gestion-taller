import {
  CallHandler,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import {
  AssistantRateLimiterService,
  RateLimitReason,
} from './assistant-rate-limiter.service';

const MESSAGES: Record<RateLimitReason, string> = {
  IN_FLIGHT:
    'Ya hay una petición del asistente en curso. Espera a que termine.',
  USER_MINUTE: 'Demasiadas peticiones al asistente. Espera un momento.',
  USER_DAY: 'Has alcanzado el límite diario del asistente.',
  TENANT_DAY: 'El taller ha alcanzado el límite diario del asistente.',
};

/** Reserva cupo antes del handler y lo libera al terminar (éxito, error o cancelación). */
@Injectable()
export class AssistantRateLimitInterceptor implements NestInterceptor {
  constructor(private readonly limiter: AssistantRateLimiterService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<{
      user?: { tenantId?: string; userId?: string };
    }>();
    const response = http.getResponse<{
      setHeader: (name: string, value: string) => void;
    }>();
    const result = this.limiter.tryAcquire(
      request.user?.tenantId ?? '',
      request.user?.userId ?? '',
    );
    if ('reason' in result) {
      response.setHeader('Retry-After', String(result.retryAfterSeconds));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: MESSAGES[result.reason],
          retryAfterSeconds: result.retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return next.handle().pipe(finalize(() => result.release()));
  }
}
