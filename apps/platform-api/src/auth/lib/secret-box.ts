import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';

/**
 * Cifrado AES-256-GCM. Formato: v1.<iv>.<tag>.<texto> (base64url).
 * `aad` (p. ej. el id del usuario) ata el texto cifrado a su dueño.
 */
export function encryptSecret(
  key: Buffer,
  plaintext: string,
  aad: string,
): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad));
  const data = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  return [
    VERSION,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    data.toString('base64url'),
  ].join('.');
}

/** Lanza si el texto está manipulado, la clave es otra o el `aad` no coincide. */
export function decryptSecret(key: Buffer, boxed: string, aad: string): string {
  const [version, iv, tag, data] = boxed.split('.');
  if (version !== VERSION || !iv || !tag || data === undefined) {
    throw new Error('Formato de secreto no válido.');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(iv, 'base64url'),
  );
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
