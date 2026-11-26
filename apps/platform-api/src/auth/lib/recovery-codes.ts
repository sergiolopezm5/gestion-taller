import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { base32Encode } from './base32';

export const RECOVERY_CODE_COUNT = 10;

/** 16 caracteres base32 (80 bits) con el formato xxxx-xxxx-xxxx-xxxx. */
export function generateRecoveryCode(): string {
  const raw = base32Encode(randomBytes(10)).toLowerCase();
  return raw.match(/.{4}/g).join('-');
}

export function normalizeRecoveryCode(code: string): string {
  return code.replace(/[\s-]/g, '').toLowerCase();
}

/** SHA-256: con 80 bits de entropía no hace falta un hash lento. */
export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex');
}

/** Devuelve el hash que coincide (comparando todos) o null. */
export function findRecoveryHash(
  code: string,
  hashes: string[],
): string | null {
  const candidate = Buffer.from(hashRecoveryCode(code), 'hex');
  let found: string | null = null;
  for (const hash of hashes) {
    const stored = Buffer.from(hash, 'hex');
    if (
      stored.length === candidate.length &&
      timingSafeEqual(stored, candidate)
    ) {
      found = hash;
    }
  }
  return found;
}
