import { Logger } from '@nestjs/common';

export const SESSION_CONFIG = 'SESSION_CONFIG';

export type CookieSecureMode = 'auto' | boolean;

export type SessionConfig = {
  /** Sin «Recordarme»: inactividad máxima. La cookie es persistente (`Max-Age`) y se desliza con el uso (D-427). */
  idleTtlMs: number;
  rememberTtlMs: number;
  appTtlMs: number;
  /** Tope de toda la familia de refrescos, por mucho que se use. */
  absoluteTtlMs: number;
  cookieSecure: CookieSecureMode;
  cookiePath: string;
};

const UNIT_MS: Record<string, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

/** Duración `<entero><s|m|h|d>` (p. ej. `12h`, `30d`) a milisegundos. Otro formato o cero → error. */
export function parseDuration(raw: string, name: string): number {
  const match = /^(\d+)\s*([smhd])$/i.exec(raw.trim());
  const ms = match ? Number(match[1]) * UNIT_MS[match[2].toLowerCase()] : 0;
  if (!match || !Number.isSafeInteger(ms) || ms <= 0) {
    throw new Error(
      `${name} no válido: "${raw}" (usa un entero positivo con unidad s, m, h o d, p. ej. 12h)`,
    );
  }
  return ms;
}

export function parseCookieSecure(raw: string | undefined): CookieSecureMode {
  const v = raw?.trim().toLowerCase();
  if (!v || v === 'auto') return 'auto';
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw new Error(
    `SESSION_COOKIE_SECURE no válido: "${raw}" (usa auto, true o false)`,
  );
}

/** El Path debe empezar por `/` y no puede traer `;`, espacios ni caracteres de control. */
export function parseCookiePath(raw: string | undefined): string {
  const v = raw?.trim() || '/auth';
  if (!/^\/[\x21-\x3a\x3c-\x7e]*$/.test(v)) {
    throw new Error(
      `SESSION_COOKIE_PATH no válido: "${raw}" (debe empezar por / y no llevar ; ni espacios)`,
    );
  }
  return v;
}

/** Lee y valida la configuración de sesión. Lanza al arrancar si algún valor no es válido. */
export function loadSessionConfig(
  get: (key: string) => string | undefined,
): SessionConfig {
  const duration = (key: string, fallback: string) =>
    parseDuration(get(key)?.trim() || fallback, key);
  return {
    idleTtlMs: duration('SESSION_IDLE_TTL', '7d'),
    rememberTtlMs: duration('SESSION_REMEMBER_TTL', '30d'),
    appTtlMs: duration('SESSION_APP_TTL', '90d'),
    absoluteTtlMs: duration('SESSION_ABSOLUTE_TTL', '365d'),
    cookieSecure: parseCookieSecure(get('SESSION_COOKIE_SECURE')),
    cookiePath: parseCookiePath(get('SESSION_COOKIE_PATH')),
  };
}

/** Deja en el log del arranque cómo quedará la cookie de refresco. */
export function logSessionConfig(config: SessionConfig, logger: Logger) {
  const secure =
    config.cookieSecure === 'auto'
      ? 'auto (Secure solo si la petición llega por HTTPS)'
      : String(config.cookieSecure);
  const message = `Cookie de sesión gt_refresh: Path=${config.cookiePath}, Secure=${secure}`;
  if (config.cookieSecure === true) {
    logger.log(message);
  } else {
    logger.warn(
      `${message}. Sin HTTPS la cookie de refresco viaja en claro; usa SESSION_COOKIE_SECURE=true si la instalación tiene TLS`,
    );
  }
}
