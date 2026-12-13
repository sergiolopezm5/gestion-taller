import type { Request } from 'express';
import type { SessionConfig } from './session-config';

export const REFRESH_COOKIE = 'gt_refresh';

/**
 * Valores de las cookies de la cabecera `Cookie`. Si un nombre llega repetido gana la primera
 * aparición (la más específica según el navegador).
 */
export function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name || cookies.has(name)) continue;
    let value = part.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1);
    }
    cookies.set(name, value);
  }
  return cookies;
}

export function readRefreshCookie(req: Request): string | undefined {
  return parseCookies(req.headers.cookie).get(REFRESH_COOKIE);
}

/** `Secure` según SESSION_COOKIE_SECURE; en `auto`, solo si la petición llegó por HTTPS (`req.secure`, con trust proxy). */
export function isCookieSecure(req: Request, config: SessionConfig): boolean {
  return config.cookieSecure === 'auto' ? req.secure : config.cookieSecure;
}

function attributes(secure: boolean, path: string): string[] {
  const attrs = ['HttpOnly', 'SameSite=Strict', `Path=${path}`];
  if (secure) attrs.push('Secure');
  return attrs;
}

/** `Max-Age` solo en sesiones persistentes; sin él, la cookie es de sesión. */
export function buildRefreshCookie(
  value: string,
  opts: { secure: boolean; path: string; maxAgeSeconds?: number },
): string {
  const attrs = attributes(opts.secure, opts.path);
  if (opts.maxAgeSeconds !== undefined) {
    attrs.push(`Max-Age=${opts.maxAgeSeconds}`);
  }
  return `${REFRESH_COOKIE}=${value}; ${attrs.join('; ')}`;
}

/** Mismo nombre y mismo Path con `Max-Age=0`. */
export function buildClearCookie(opts: {
  secure: boolean;
  path: string;
}): string {
  return `${REFRESH_COOKIE}=; ${attributes(opts.secure, opts.path).join('; ')}; Max-Age=0`;
}
