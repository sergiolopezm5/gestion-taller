import { readdirSync, readFileSync } from 'node:fs';
import { decodeProtectedHeader, importJWK, jwtVerify } from 'jose';
import { join } from 'node:path';
import { TEST_KEYRING } from '../../test/support/signing';
import {
  contractValidator,
  readJson,
  V1_DIR,
} from '../../test/support/schemas';

const validate = contractValidator();
const expectValid = (schema: string, data: unknown) => {
  const { ok, errors } = validate(schema, data);
  expect({ schema, errors }).toEqual({ schema, errors: [] });
  expect(ok).toBe(true);
};

describe('fixtures de contracts/platform/v1', () => {
  it.each([
    ['register.request.json', 'register.request'],
    ['register.response.json', 'register.response'],
    ['heartbeat.request.json', 'heartbeat.request'],
    ['heartbeat.response.json', 'heartbeat.response'],
    ['rotate-key.request.json', 'rotate-key.request'],
    ['rotate-key.response.json', 'rotate-key.response'],
    ['desired-state.example.payload.json', 'desired-state'],
    ['desired-state.saas.example.payload.json', 'desired-state'],
  ])('%s valida contra %s', (file, schema) => {
    expectValid(schema, readJson(file));
  });

  it('el estado deseado admite license ausente, null y con campos futuros, y rechaza una mal formada', () => {
    const base = readJson('desired-state.example.payload.json');
    const withoutLicense = { ...base };
    delete withoutLicense.license;
    expect(validate('desired-state', withoutLicense).ok).toBe(true);
    expect(validate('desired-state', { ...base, license: null }).ok).toBe(true);
    expect(
      validate('desired-state', {
        ...base,
        license: { ...base.license, state: 'ACTIVE', limits: { maxUsers: 5 } },
      }).ok,
    ).toBe(true);
    expect(
      validate('desired-state', { ...base, license: { plan: 'BASE' } }).ok,
    ).toBe(false);
    expect(
      validate('desired-state', {
        ...base,
        license: {
          plan: 'BASE',
          features: { plateLookup: 'si', aiEstimation: true },
        },
      }).ok,
    ).toBe(false);
    expect(
      validate('desired-state', {
        ...base,
        tenants: [{ ...base.tenants[0], license: 'COMPLETO' }],
      }).ok,
    ).toBe(false);
  });

  it('cada fixture de errors/ valida contra el esquema de error', () => {
    const files = readdirSync(join(V1_DIR, 'errors'));
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const file of files) expectValid('error', readJson('errors', file));
  });

  it('los esquemas rechazan lo evidentemente inválido', () => {
    expect(validate('heartbeat.request', { nonce: 'corto' }).ok).toBe(false);
    expect(
      validate('heartbeat.request', {
        nonce: 'a'.repeat(20),
        update: { error: 'texto libre' },
      }).ok,
    ).toBe(false);
    expect(validate('register.request', {}).ok).toBe(false);
    expect(validate('keyring', { version: 1, keys: [{ kid: 'a' }] }).ok).toBe(
      false,
    );
  });

  it('el llavero de pruebas y el de producción (vacío) validan', () => {
    expectValid('keyring', JSON.parse(readFileSync(TEST_KEYRING, 'utf8')));
    expectValid(
      'keyring',
      JSON.parse(readFileSync(join(V1_DIR, '..', 'keyring.json'), 'utf8')),
    );
  });

  describe('JWS de ejemplo', () => {
    const jws = () =>
      readFileSync(join(V1_DIR, 'desired-state.example.jws'), 'utf8').trim();
    const publicKey = async () => {
      const entry = JSON.parse(readFileSync(TEST_KEYRING, 'utf8')).keys[0];
      return importJWK(
        { kty: 'OKP', crv: 'Ed25519', x: entry.publicKey },
        'EdDSA',
      );
    };

    it('verifica con la clave de pruebas y coincide con el payload decodificado', async () => {
      const payload = readJson('desired-state.example.payload.json');
      const { payload: verified } = await jwtVerify(jws(), await publicKey(), {
        algorithms: ['EdDSA'],
        issuer: 'platform',
        currentDate: new Date(payload.iat * 1000),
      });
      expect(verified).toEqual(payload);
      expect(decodeProtectedHeader(jws())).toEqual({
        alg: 'EdDSA',
        typ: 'JWT',
        kid: 'test-only-1',
      });
      expect(readJson('heartbeat.response.json').desiredState).toBe(jws());
      expect(payload.nonce).toBe(readJson('heartbeat.request.json').nonce);
    });

    it('no verifica con otra clave', async () => {
      const other = await importJWK(
        {
          kty: 'OKP',
          crv: 'Ed25519',
          x: '75_9zS9EZvbvljOc13lbxlvKL-UDMJyhMWUmmlJcGJY',
        },
        'EdDSA',
      );
      await expect(
        jwtVerify(jws(), other, { algorithms: ['EdDSA'] }),
      ).rejects.toBeDefined();
    });
  });
});
