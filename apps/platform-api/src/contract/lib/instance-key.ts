import { randomBytes, timingSafeEqual } from 'node:crypto';
import { sha256Hex } from '../../lifecycle/secrets';

/** Clave de instancia: 256 bits en base64url (43 caracteres). Solo su SHA-256 se guarda. */
export const INSTANCE_KEY_BYTES = 32;
export const PREVIOUS_KEY_TTL_MS = 24 * 60 * 60_000;
const KEY_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/** Hash que se compara cuando la instancia no existe: el coste es el mismo que con una real. */
const DUMMY_HASH = sha256Hex('instancia-inexistente');

export function generateInstanceKey(): { key: string; hash: string } {
  const key = randomBytes(INSTANCE_KEY_BYTES).toString('base64url');
  return { key, hash: sha256Hex(key) };
}

/** Hash de la clave presentada, o null si no tiene la forma de una clave (se trata como errónea). */
export function hashPresentedKey(presented: string | undefined): string | null {
  return presented && KEY_SHAPE.test(presented) ? sha256Hex(presented) : null;
}

function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

export interface KeyHolder {
  keyHash: string | null;
  previousKeyHash: string | null;
  previousKeyExpiresAt: Date | null;
}

export type KeyMatch = 'current' | 'previous' | null;

/**
 * Compara en tiempo constante con la clave actual y con la anterior (si no caducó).
 * Siempre hace las dos comparaciones, exista o no la instancia y cualquiera que sea el resultado.
 */
export function matchKey(
  holder: KeyHolder | null,
  presentedHash: string | null,
  now: Date,
): KeyMatch {
  const presented = presentedHash ?? DUMMY_HASH;
  const current = safeEqualHex(presented, holder?.keyHash ?? DUMMY_HASH);
  const previousAlive =
    !!holder?.previousKeyHash &&
    !!holder.previousKeyExpiresAt &&
    holder.previousKeyExpiresAt.getTime() > now.getTime();
  const previous = safeEqualHex(
    presented,
    previousAlive ? holder!.previousKeyHash! : DUMMY_HASH,
  );
  const valid = presentedHash !== null && !!holder;
  if (valid && holder!.keyHash && current) return 'current';
  if (valid && previousAlive && previous) return 'previous';
  return null;
}
