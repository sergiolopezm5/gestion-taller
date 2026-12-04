export const LOCKOUT_THRESHOLD = 5;
const BASE_MS = 60_000;
const MAX_MS = 60 * 60_000;

/**
 * Espera tras `failedAttempts` fallos seguidos: 0 por debajo de 5; desde el 5.º,
 * 1 min y se duplica con cada fallo más, hasta 1 h.
 */
export function lockoutDelayMs(failedAttempts: number): number {
  if (failedAttempts < LOCKOUT_THRESHOLD) return 0;
  const exponent = Math.min(failedAttempts - LOCKOUT_THRESHOLD, 20);
  return Math.min(BASE_MS * 2 ** exponent, MAX_MS);
}

export function lockedUntilFor(failedAttempts: number, now: Date): Date | null {
  const delay = lockoutDelayMs(failedAttempts);
  return delay > 0 ? new Date(now.getTime() + delay) : null;
}

/** Segundos que faltan para el desbloqueo (0 si no está bloqueada). */
export function retryAfterSeconds(lockedUntil: Date | null, now: Date): number {
  if (!lockedUntil || lockedUntil <= now) return 0;
  return Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000);
}

/**
 * Bloqueo en memoria para emails que no existen: así la respuesta (423 incluido)
 * no delata qué cuentas existen. Tamaño acotado.
 */
export class GhostLockouts {
  private readonly entries = new Map<
    string,
    { failed: number; lockedUntil: Date | null }
  >();

  constructor(private readonly maxEntries = 5000) {}

  lockedUntil(key: string, now: Date): Date | null {
    const entry = this.entries.get(key);
    return entry?.lockedUntil && entry.lockedUntil > now
      ? entry.lockedUntil
      : null;
  }

  registerFailure(key: string, now: Date) {
    if (!this.entries.has(key) && this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    const failed = (this.entries.get(key)?.failed ?? 0) + 1;
    this.entries.set(key, { failed, lockedUntil: lockedUntilFor(failed, now) });
  }
}
