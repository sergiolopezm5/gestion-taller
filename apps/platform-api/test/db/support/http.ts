import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';

let counter = 0;
/** IP distinta por petición: así el rate limit por IP no interfiere salvo que el test lo pida. */
export function nextIp() {
  counter += 1;
  return `10.${(counter >> 16) & 255}.${(counter >> 8) & 255}.${counter & 255}`;
}

export interface ReqOpts {
  cookie?: string;
  body?: unknown;
  ip?: string;
  /** false = no manda X-Platform-Request. */
  csrf?: boolean;
  ua?: string;
  query?: Record<string, string | number>;
}

export function call(
  app: INestApplication,
  method: 'get' | 'post' | 'patch' | 'delete' | 'put',
  path: string,
  opts: ReqOpts = {},
) {
  const req = request(app.getHttpServer())
    [method](path)
    .set('X-Forwarded-For', opts.ip ?? nextIp())
    .set('User-Agent', opts.ua ?? 'jest-e2e');
  if (opts.csrf !== false && method !== 'get') {
    req.set('X-Platform-Request', '1');
  }
  if (opts.cookie) req.set('Cookie', opts.cookie);
  if (opts.query) req.query(opts.query);
  if (opts.body !== undefined) req.send(opts.body as object);
  return req;
}

export const SESSION_COOKIE = '__Host-platform_session';

export function setCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return raw ?? [];
}

/** `nombre=valor` de la cookie de sesión de la respuesta (lo que mandaría el navegador). */
export function sessionCookie(res: request.Response): string {
  const found = setCookies(res).find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!found) throw new Error('La respuesta no trae cookie de sesión.');
  return found.split(';')[0];
}
