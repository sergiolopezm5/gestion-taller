import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  freshSigning,
  TEST_KEYRING,
  testSigningEnv,
} from '../../../test/support/signing';
import { V1_DIR } from '../../../test/support/schemas';
import {
  isTestOnlyEntry,
  KeyringError,
  loadSigningMaterial,
  parseKeyring,
  TEST_ONLY_PUBLIC_KEY,
} from './keyring';

describe('clave TEST-ONLY', () => {
  const env = testSigningEnv();
  const load = (allowTestKey?: boolean) =>
    loadSigningMaterial(
      env.PLATFORM_SIGNING_KEY_FILE,
      env.PLATFORM_SIGNING_KID,
      env.PLATFORM_KEYRING_FILE,
      { allowTestKey },
    );
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  it('se rechaza por defecto', () => {
    expect(() => load()).toThrow(KeyringError);
    expect(() => load(false)).toThrow(/TEST-ONLY/);
  });

  it('solo se admite con el permiso explícito de tests, y se avisa por stderr', () => {
    expect(load(true).kid).toBe('test-only-1');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('PLATFORM_ALLOW_TEST_SIGNING_KEY=1'),
    );
  });

  it('la constante coincide con la pública de test-keys', () => {
    const jwk = JSON.parse(
      readFileSync(join(V1_DIR, 'test-keys/TEST-ONLY.public.jwk.json'), 'utf8'),
    );
    expect(TEST_ONLY_PUBLIC_KEY).toBe(jwk.x);
  });

  it('se detecta por kid y por clave pública, aunque el kid sea otro', () => {
    const base = {
      alg: 'EdDSA' as const,
      status: 'active' as const,
      publicKey: 'A'.repeat(43),
    };
    expect(isTestOnlyEntry({ ...base, kid: 'TEST-ONLY-9' })).toBe(true);
    expect(isTestOnlyEntry({ ...base, kid: 'p-1' })).toBe(false);
    expect(
      isTestOnlyEntry({ ...base, kid: 'p-1', publicKey: TEST_ONLY_PUBLIC_KEY }),
    ).toBe(true);
  });

  it('un llavero real con una entrada de pruebas "next" también se rechaza', () => {
    const good = freshSigning('p-1');
    const ring = JSON.parse(
      readFileSync(good.env.PLATFORM_KEYRING_FILE, 'utf8'),
    );
    ring.keys.push({
      kid: 'otro',
      alg: 'EdDSA',
      publicKey: TEST_ONLY_PUBLIC_KEY,
      status: 'next',
    });
    writeFileSync(good.env.PLATFORM_KEYRING_FILE, JSON.stringify(ring));
    expect(() =>
      loadSigningMaterial(
        good.env.PLATFORM_SIGNING_KEY_FILE,
        'p-1',
        good.env.PLATFORM_KEYRING_FILE,
      ),
    ).toThrow(/TEST-ONLY/);
  });

  it('el llavero de producción (contracts/platform/keyring.json) no contiene claves de pruebas', () => {
    const keys = parseKeyring(
      readFileSync(join(V1_DIR, '..', 'keyring.json'), 'utf8'),
    );
    expect(keys.filter(isTestOnlyEntry)).toEqual([]);
    expect(readFileSync(TEST_KEYRING, 'utf8')).toContain(TEST_ONLY_PUBLIC_KEY);
  });
});
