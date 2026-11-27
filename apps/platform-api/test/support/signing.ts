import { generateKeyPairSync } from 'node:crypto';
import { chmodSync, copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** Claves de PRUEBAS (TEST ONLY) versionadas con las fixtures del contrato. */
export const TEST_KEYS_DIR = resolve(
  __dirname,
  '../../../../contracts/platform/v1/test-keys',
);
export const TEST_KID = 'test-only-1';
export const TEST_PRIVATE_PEM = join(TEST_KEYS_DIR, 'TEST-ONLY.private.pem');
export const TEST_KEYRING = join(TEST_KEYS_DIR, 'keyring.test.json');

export interface SigningEnv {
  PLATFORM_SIGNING_KEY_FILE: string;
  PLATFORM_SIGNING_KID: string;
  PLATFORM_KEYRING_FILE: string;
  /** Solo tests: permite la clave TEST-ONLY (el arranque real la rechaza). */
  PLATFORM_ALLOW_TEST_SIGNING_KEY?: string;
}

/** Git no guarda el modo 0400: se copia la clave de pruebas a un temporal con ese modo. */
export function testSigningEnv(): SigningEnv {
  const dir = mkdtempSync(join(tmpdir(), 'platform-signing-'));
  const keyFile = join(dir, 'signing.pem');
  copyFileSync(TEST_PRIVATE_PEM, keyFile);
  chmodSync(keyFile, 0o400);
  return {
    PLATFORM_SIGNING_KEY_FILE: keyFile,
    PLATFORM_SIGNING_KID: TEST_KID,
    PLATFORM_KEYRING_FILE: TEST_KEYRING,
    PLATFORM_ALLOW_TEST_SIGNING_KEY: '1',
  };
}

/** Par nuevo con su llavero (para los tests que necesitan claves distintas). */
export function freshSigning(
  kid = 'fresh-1',
  opts: { mode?: number; status?: string; type?: 'ed25519' | 'rsa' } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'platform-signing-'));
  const pair =
    opts.type === 'rsa'
      ? generateKeyPairSync('rsa', { modulusLength: 2048 })
      : generateKeyPairSync('ed25519');
  const keyFile = join(dir, 'signing.pem');
  writeFileSync(
    keyFile,
    pair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  );
  chmodSync(keyFile, opts.mode ?? 0o400);
  const x =
    opts.type === 'rsa'
      ? 'A'.repeat(43)
      : (pair.publicKey.export({ format: 'jwk' }).x as string);
  const keyringFile = join(dir, 'keyring.json');
  writeFileSync(
    keyringFile,
    JSON.stringify({
      version: 1,
      keys: [
        { kid, alg: 'EdDSA', publicKey: x, status: opts.status ?? 'active' },
      ],
    }),
  );
  return {
    env: {
      PLATFORM_SIGNING_KEY_FILE: keyFile,
      PLATFORM_SIGNING_KID: kid,
      PLATFORM_KEYRING_FILE: keyringFile,
    } as SigningEnv,
    publicKey: pair.publicKey,
    privateKey: pair.privateKey,
  };
}
