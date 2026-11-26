import { createHash, randomBytes } from 'node:crypto';

/** Token de registro (instancias dedicadas): 256 bits, caduca a las 72 h. */
export const REGISTRATION_TOKEN_TTL_MS = 72 * 60 * 60_000;
/** Código de activación (talleres): 120 bits, un solo uso, caduca a los 7 días. */
export const ACTIVATION_CODE_TTL_MS = 7 * 24 * 60 * 60_000;

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_BYTES = 15; // 120 bits = 24 caracteres base32
const GROUP = 4;

export interface IssuedSecret {
  /** Valor en claro: se muestra UNA vez y no se guarda. */
  secret: string;
  /** SHA-256 en hex: lo único que se guarda. */
  hash: string;
  expiresAt: Date;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function crockfordEncode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += CROCKFORD[(value << (5 - bits)) & 31];
  return out;
}

export function issueRegistrationToken(now = new Date()): IssuedSecret {
  const secret = randomBytes(32).toString('base64url');
  return {
    secret,
    hash: hashRegistrationToken(secret),
    expiresAt: new Date(now.getTime() + REGISTRATION_TOKEN_TTL_MS),
  };
}

export function hashRegistrationToken(token: string): string {
  return sha256Hex(token.trim());
}

export function issueActivationCode(now = new Date()): IssuedSecret {
  const raw = crockfordEncode(randomBytes(CODE_BYTES));
  const secret = raw.match(new RegExp(`.{1,${GROUP}}`, 'g'))!.join('-');
  return {
    secret,
    hash: hashActivationCode(secret),
    expiresAt: new Date(now.getTime() + ACTIVATION_CODE_TTL_MS),
  };
}

/** Normaliza lo que teclea una persona: mayúsculas, sin guiones ni espacios, I/L -> 1, O -> 0. */
export function normalizeActivationCode(code: string): string {
  return code
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
}

export function hashActivationCode(code: string): string {
  return sha256Hex(normalizeActivationCode(code));
}

export function isExpired(expiresAt: Date | null, now = new Date()): boolean {
  return !expiresAt || expiresAt.getTime() <= now.getTime();
}
