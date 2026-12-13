/** Fallos seguidos a partir de los cuales la cuenta espera (T-0042, SEC-02). */
export const LOGIN_LOCKOUT_THRESHOLD = 10;
export const LOGIN_LOCKOUT_BASE_MS = 60_000;
export const LOGIN_LOCKOUT_MAX_MS = 15 * 60_000;
/** Los fallos anteriores al último en más de este tiempo no cuentan. */
export const LOGIN_FAILURE_MEMORY_MS = 24 * 60 * 60_000;

/**
 * Espera tras `failedAttempts` fallos seguidos: 0 por debajo de 10; desde el 10.º, 1 min y se
 * duplica con cada fallo más, hasta 15 min.
 */
export function loginLockoutDelayMs(failedAttempts: number): number {
  if (failedAttempts < LOGIN_LOCKOUT_THRESHOLD) return 0;
  const exponent = Math.min(failedAttempts - LOGIN_LOCKOUT_THRESHOLD, 20);
  return Math.min(LOGIN_LOCKOUT_BASE_MS * 2 ** exponent, LOGIN_LOCKOUT_MAX_MS);
}

export function loginLockedUntilFor(
  failedAttempts: number,
  now: Date,
): Date | null {
  const delay = loginLockoutDelayMs(failedAttempts);
  return delay > 0 ? new Date(now.getTime() + delay) : null;
}

/** Segundos que faltan para el desbloqueo (0 si no está bloqueada). */
export function loginRetryAfterSeconds(
  lockedUntil: Date | null,
  now: Date,
): number {
  if (!lockedUntil || lockedUntil <= now) return 0;
  return Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000);
}

/** `juan@dominio.es` → `j***@d***.es`, para los logs. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.trim().toLowerCase().split('@');
  const dot = domain.lastIndexOf('.');
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  return `${local.slice(0, 1)}***@${host.slice(0, 1)}***${tld}`;
}
