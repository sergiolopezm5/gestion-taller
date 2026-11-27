import {
  createPrivateKey,
  createPublicKey,
  KeyObject,
  timingSafeEqual,
} from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

/** Llavero: solo claves PÚBLICAS. `contracts/platform/keyring.json`. */
export type KeyStatus = 'active' | 'next' | 'revoked';

export interface KeyringEntry {
  kid: string;
  alg: 'EdDSA';
  /** Clave pública Ed25519 en bruto (32 bytes), base64url (el `x` de un JWK). */
  publicKey: string;
  status: KeyStatus;
  notBefore?: string;
  revokedAt?: string;
}

export class KeyringError extends Error {}

const KID = /^[A-Za-z0-9._-]{1,64}$/;
const B64URL_32 = /^[A-Za-z0-9_-]{43}$/;
const STATUSES: readonly KeyStatus[] = ['active', 'next', 'revoked'];

export function parseKeyring(text: string): KeyringEntry[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new KeyringError('El llavero no es un JSON válido.');
  }
  const keys = (data as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(keys)) {
    throw new KeyringError('El llavero debe tener un array "keys".');
  }
  const seen = new Set<string>();
  return keys.map((raw, index) => {
    const entry = raw as Partial<KeyringEntry> | null;
    const where = `keys[${index}]`;
    if (!entry || typeof entry !== 'object') {
      throw new KeyringError(`${where} no es un objeto.`);
    }
    if (typeof entry.kid !== 'string' || !KID.test(entry.kid)) {
      throw new KeyringError(`${where}.kid no es válido.`);
    }
    if (seen.has(entry.kid)) {
      throw new KeyringError(`${where}.kid está repetido.`);
    }
    seen.add(entry.kid);
    if (entry.alg !== 'EdDSA') {
      throw new KeyringError(`${where}.alg debe ser EdDSA.`);
    }
    if (
      typeof entry.publicKey !== 'string' ||
      !B64URL_32.test(entry.publicKey)
    ) {
      throw new KeyringError(`${where}.publicKey no es una clave Ed25519.`);
    }
    if (!STATUSES.includes(entry.status as KeyStatus)) {
      throw new KeyringError(`${where}.status no es válido.`);
    }
    return entry as KeyringEntry;
  });
}

export function readKeyring(file: string): KeyringEntry[] {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    throw new KeyringError(
      'No se puede leer el llavero (PLATFORM_KEYRING_FILE).',
    );
  }
  return parseKeyring(text);
}

/** Lee la clave privada Ed25519 (PEM PKCS8). Exige fichero regular y sin acceso de grupo/otros. */
export function readSigningKey(file: string): KeyObject {
  let mode: number;
  try {
    const stat = statSync(file);
    if (!stat.isFile()) throw new Error('no es un fichero');
    mode = stat.mode;
  } catch {
    throw new KeyringError(
      'No se puede leer la clave de firma (PLATFORM_SIGNING_KEY_FILE).',
    );
  }
  if ((mode & 0o077) !== 0) {
    throw new KeyringError(
      'La clave de firma no puede ser accesible por grupo ni otros (usa modo 0400).',
    );
  }
  let key: KeyObject;
  try {
    key = createPrivateKey(readFileSync(file));
  } catch {
    throw new KeyringError('La clave de firma no es una clave privada válida.');
  }
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new KeyringError('La clave de firma debe ser Ed25519.');
  }
  return key;
}

/** `x` (base64url) de la clave pública que corresponde a una privada Ed25519. */
export function publicKeyOf(privateKey: KeyObject): string {
  const jwk = createPublicKey(privateKey).export({ format: 'jwk' });
  return jwk.x as string;
}

export interface SigningMaterial {
  kid: string;
  privateKey: KeyObject;
  keyring: KeyringEntry[];
}

/** Clave pública TEST-ONLY de `contracts/platform/v1/test-keys` (su privada está en el repo). */
export const TEST_ONLY_PUBLIC_KEY =
  'zpEoGoP-BpY91zJEVHlpVxSTnnWcraoNQRhqpijnBP0';
const TEST_ONLY_KID = /^test-only/i;

/** Una entrada de pruebas (por `kid` o por su clave pública) no puede estar en un llavero real. */
export function isTestOnlyEntry(entry: KeyringEntry): boolean {
  return (
    TEST_ONLY_KID.test(entry.kid) || entry.publicKey === TEST_ONLY_PUBLIC_KEY
  );
}

export interface LoadSigningOptions {
  /** Solo tests (`PLATFORM_ALLOW_TEST_SIGNING_KEY=1`): permite la clave TEST-ONLY. */
  allowTestKey?: boolean;
}

/** Carga y cruza clave privada, `kid` y llavero. Cualquier incoherencia lanza KeyringError. */
export function loadSigningMaterial(
  keyFile: string,
  kid: string,
  keyringFile: string,
  options: LoadSigningOptions = {},
): SigningMaterial {
  const keyring = readKeyring(keyringFile);
  if (keyring.some(isTestOnlyEntry)) {
    if (!options.allowTestKey) {
      throw new KeyringError(
        'El llavero contiene una clave de pruebas (TEST-ONLY): no se admite fuera de los tests.',
      );
    }
    console.error(
      'AVISO: PLATFORM_ALLOW_TEST_SIGNING_KEY=1 activo (clave TEST-ONLY permitida). Solo para tests: NUNCA en producción.',
    );
  }
  const privateKey = readSigningKey(keyFile);
  const entry = keyring.find((k) => k.kid === kid);
  if (!entry) {
    throw new KeyringError('PLATFORM_SIGNING_KID no está en el llavero.');
  }
  if (entry.status !== 'active') {
    throw new KeyringError(
      'La clave de firma debe estar "active" en el llavero.',
    );
  }
  const derived = Buffer.from(publicKeyOf(privateKey));
  const listed = Buffer.from(entry.publicKey);
  if (derived.length !== listed.length || !timingSafeEqual(derived, listed)) {
    throw new KeyringError(
      'La clave pública del llavero no coincide con la clave de firma.',
    );
  }
  return { kid, privateKey, keyring };
}
