import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { parseAllowedOrigins } from '../config/cors';
import { FixedWindowLimiter, ipLimitKey } from '../settings/lib/rate-limiters';

export const CSRF_HEADER = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'gestion-taller';
export const SESSION_REQUESTS_PER_MINUTE = 60;

/** 60 peticiones por minuto y por IP, compartidas por `/auth/refresh` y `/auth/logout`. */
@Injectable()
export class SessionRateLimiter extends FixedWindowLimiter {
  limit = SESSION_REQUESTS_PER_MINUTE;

  check(ip: string | undefined) {
    return this.hit(ipLimitKey(ip));
  }
}

/**
 * `POST /auth/login` (T-0064, SEC-50): la cabecera obliga al preflight, así que un formulario HTML
 * de otra web (CSRF de login, que plantaría la cookie de sesión del atacante) no llega a entrar.
 */
@Injectable()
export class CsrfHeaderGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (req.headers[CSRF_HEADER] !== CSRF_HEADER_VALUE) {
      throw new ForbiddenException('Petición no permitida');
    }
    return true;
  }
}

/**
 * Protección de `/auth/refresh` y `/auth/logout` (T-0064). La cookie es SameSite=Strict, pero eso
 * se decide por *sitio* y no basta (subdominios, otro puerto de la misma IP). Orden:
 * 1. limitador por IP (antes de leer la cookie) → 429 con `Retry-After`;
 * 2. cabecera `X-Requested-With: gestion-taller` (fuerza el preflight de CORS) → 403;
 * 3. `Origin` obligatorio y estricto: de `CORS_ALLOWED_ORIGINS` o del mismo host que la petición.
 *    La regla de redes privadas de CORS no cuenta aquí → 403.
 */
@Injectable()
export class SessionRequestGuard implements CanActivate {
  private readonly allowedOrigins: Set<string>;

  constructor(
    config: ConfigService,
    private readonly limiter: SessionRateLimiter,
  ) {
    this.allowedOrigins = new Set(
      parseAllowedOrigins(config.get<string>('CORS_ALLOWED_ORIGINS')),
    );
  }

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const limit = this.limiter.check(req.ip);
    if (!limit.ok) {
      const { retryAfterSeconds } = limit as { retryAfterSeconds: number };
      res.setHeader('Retry-After', String(retryAfterSeconds));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Demasiadas peticiones. Inténtalo de nuevo en un momento',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (req.headers[CSRF_HEADER] !== CSRF_HEADER_VALUE) {
      throw new ForbiddenException('Petición no permitida');
    }
    if (!this.originAllowed(req)) {
      throw new ForbiddenException('Petición no permitida');
    }
    return true;
  }

  private originAllowed(req: Request): boolean {
    const origin = req.headers.origin;
    if (typeof origin !== 'string' || !origin) return false;
    let host: string;
    try {
      const url = new URL(origin);
      if (!['http:', 'https:'].includes(url.protocol)) return false;
      if (this.allowedOrigins.has(url.origin)) return true;
      host = url.host.toLowerCase();
    } catch {
      return false;
    }
    return host === this.requestHost(req);
  }

  /** `X-Forwarded-Host` solo con trust proxy; si no, `Host`. */
  private requestHost(req: Request): string {
    let value: string | undefined;
    if (req.app?.get('trust proxy')) {
      const forwarded = req.headers['x-forwarded-host'];
      value = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
        ?.split(',')[0]
        ?.trim();
    }
    return (value || req.headers.host || '').toLowerCase();
  }
}
