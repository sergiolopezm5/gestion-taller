import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Response } from 'express';
import { PlatformRequest } from '../common/auth-context';
import { RateLimiter } from './lib/rate-limiter';

const WINDOW_MS = 15 * 60_000;
const IP_LIMIT = 30;
const SUBJECT_LIMIT = 10;

/** Límite en memoria por IP y por email (login) o usuario (resto) en los endpoints que verifican secretos. */
@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly limiter = new RateLimiter();

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<PlatformRequest>();
    const email = (req.body as { email?: unknown } | undefined)?.email;

    const hits = [this.limiter.hit(`ip:${req.ip}`, IP_LIMIT, WINDOW_MS)];
    if (req.auth) {
      hits.push(
        this.limiter.hit(`user:${req.auth.user.id}`, SUBJECT_LIMIT, WINDOW_MS),
      );
    } else if (typeof email === 'string') {
      hits.push(
        this.limiter.hit(
          `email:${email.trim().toLowerCase().slice(0, 254)}`,
          SUBJECT_LIMIT,
          WINDOW_MS,
        ),
      );
    }
    const retryAfter = Math.max(...hits);
    if (retryAfter > 0) {
      http.getResponse<Response>().setHeader('Retry-After', String(retryAfter));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Demasiados intentos. Inténtalo de nuevo más tarde.',
          retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
