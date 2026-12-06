const BASE64URL = /^[A-Za-z0-9_-]+$/;

/**
 * Decodifica base64url sin relleno. `null` si hay caracteres ajenos o una codificación no
 * canónica (bits sobrantes distintos de cero).
 */
export function decodeBase64Url(value: unknown): Buffer | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  if (!BASE64URL.test(value)) return null;
  const bytes = Buffer.from(value, 'base64url');
  return bytes.toString('base64url') === value ? bytes : null;
}

/** Clave pública de la suscripción (`p256dh`): 65 bytes, punto sin comprimir (empieza por 0x04). */
export function isP256dh(value: unknown): boolean {
  const bytes = decodeBase64Url(value);
  return bytes !== null && bytes.length === 65 && bytes[0] === 0x04;
}

/** Secreto de autenticación (`auth`): 16 bytes. */
export function isAuthSecret(value: unknown): boolean {
  const bytes = decodeBase64Url(value);
  return bytes !== null && bytes.length === 16;
}
