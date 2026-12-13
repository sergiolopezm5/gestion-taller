import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { isIPv6 } from 'net';

/** Error con `Retry-After` (lo añade `LogoUploadErrorsFilter`). */
export class LogoRetryAfterException extends HttpException {
  constructor(
    status: HttpStatus.TOO_MANY_REQUESTS | HttpStatus.SERVICE_UNAVAILABLE,
    message: string,
    readonly retryAfterSeconds: number,
  ) {
    super({ statusCode: status, message, retryAfterSeconds }, status);
  }
}

/** 429 con `Retry-After`. */
export class LogoRateLimitException extends LogoRetryAfterException {
  constructor(message: string, retryAfterSeconds: number) {
    super(HttpStatus.TOO_MANY_REQUESTS, message, retryAfterSeconds);
  }
}

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
export const LOGO_UPLOADS_PER_HOUR = 10;
export const PUBLIC_REQUESTS_PER_MINUTE = 120;
export const PUBLIC_LIMITER_MAX_ENTRIES = 10_000;

export const MSG_UPLOADS_LIMIT =
  'Has subido demasiados logos. Inténtalo de nuevo más tarde';

const retryAfter = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

/** 10 subidas de logo por hora y usuario, en memoria (ventana deslizante). */
@Injectable()
export class LogoUploadRateLimiter {
  private readonly hits = new Map<string, number[]>();

  /** Reloj en ms; los tests lo sustituyen. */
  now: () => number = Date.now;

  /** Reserva una subida o lanza 429. */
  acquire(tenantId: string, userId: string): void {
    const now = this.now();
    const key = `${tenantId}:${userId}`;
    const recent = (this.hits.get(key) ?? []).filter(
      (at) => at > now - HOUR_MS,
    );
    if (recent.length >= LOGO_UPLOADS_PER_HOUR) {
      this.hits.set(key, recent);
      throw new LogoRateLimitException(
        MSG_UPLOADS_LIMIT,
        retryAfter(recent[0] + HOUR_MS - now),
      );
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > PUBLIC_LIMITER_MAX_ENTRIES) this.sweep(now);
  }

  private sweep(now: number) {
    for (const [key, list] of this.hits) {
      if (list.every((at) => at <= now - HOUR_MS)) this.hits.delete(key);
    }
  }
}

/**
 * Clave de limitación de una IP: las IPv4 tal cual (también las `::ffff:a.b.c.d`) y las IPv6
 * agrupadas por /64 (un cliente puede rotar dentro de su /64 sin esfuerzo).
 */
export function ipLimitKey(ip: string | undefined): string {
  const raw = (ip ?? '').trim().toLowerCase();
  if (!raw) return 'unknown';
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(raw);
  if (mapped) return mapped[1];
  if (!isIPv6(raw)) return raw;
  const [head, tail = ''] = raw.split('::');
  const headGroups = head ? head.split(':') : [];
  const tailGroups = raw.includes('::') && tail ? tail.split(':') : [];
  const groups = raw.includes('::')
    ? [
        ...headGroups,
        ...Array(Math.max(0, 8 - headGroups.length - tailGroups.length)).fill(
          '0',
        ),
        ...tailGroups,
      ]
    : headGroups;
  return (
    groups
      .slice(0, 4)
      .map((group) => group.replace(/^0+(?=.)/, ''))
      .join(':') + '::/64'
  );
}

export type PublicLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSeconds: number };

/**
 * Ventana fija por clave con el mapa acotado: al llenarse se expulsan primero las ventanas
 * caducadas y, si aun así no cabe, la entrada más antigua. Nunca se vacía entero: liberar una
 * clave bloqueada exige desbordar el mapa entero con claves nuevas (miles de peticiones).
 */
export class FixedWindowLimiter {
  private readonly windows = new Map<
    string,
    { count: number; since: number }
  >();

  /** Reloj en ms, tope del mapa, peticiones por ventana y ventana en ms; los tests los sustituyen. */
  now: () => number = Date.now;
  maxEntries: number = PUBLIC_LIMITER_MAX_ENTRIES;
  limit: number = PUBLIC_REQUESTS_PER_MINUTE;
  windowMs: number = MINUTE_MS;

  protected hit(key: string): PublicLimitResult {
    const now = this.now();
    const entry = this.windows.get(key);
    if (!entry || now - entry.since >= this.windowMs) {
      this.windows.delete(key);
      this.makeRoom(now);
      this.windows.set(key, { count: 1, since: now });
      return { ok: true };
    }
    entry.count += 1;
    if (entry.count > this.limit)
      return {
        ok: false,
        retryAfterSeconds: retryAfter(entry.since + this.windowMs - now),
      };
    return { ok: true };
  }

  /** Deshace un `hit` de la ventana vigente (si existe y su contador es > 0). */
  protected refund(key: string): void {
    const entry = this.windows.get(key);
    if (entry && entry.count > 0 && this.now() - entry.since < this.windowMs)
      entry.count -= 1;
  }

  get size(): number {
    return this.windows.size;
  }

  private makeRoom(now: number) {
    if (this.windows.size < this.maxEntries) return;
    for (const [key, entry] of this.windows) {
      if (now - entry.since >= this.windowMs) this.windows.delete(key);
    }
    while (this.windows.size >= this.maxEntries) {
      const oldest = this.windows.keys().next().value as string;
      this.windows.delete(oldest);
    }
  }
}

/** 120 peticiones por minuto y IP para los endpoints públicos `/public/pwa/*` (D-247, SEC-37). */
@Injectable()
export class PublicPwaRateLimiter extends FixedWindowLimiter {
  check(ip: string | undefined): PublicLimitResult {
    return this.hit(ipLimitKey(ip));
  }
}

/**
 * 120 peticiones por minuto y token de TV (`/display/:token/*`). Quien llama pasa el hash del
 * token (longitud fija), no el token: la ruta puede traer cadenas enormes.
 */
export class TokenRateLimiter extends FixedWindowLimiter {
  check(token: string): PublicLimitResult {
    return this.hit(token);
  }
}
