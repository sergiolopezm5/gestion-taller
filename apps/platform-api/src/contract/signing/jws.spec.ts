import { generateKeyPairSync, KeyObject } from 'node:crypto';
import {
  base64url,
  compactVerify,
  decodeProtectedHeader,
  importJWK,
  jwtVerify,
  SignJWT,
} from 'jose';
import { readFileSync } from 'node:fs';
import {
  TEST_KEYRING,
  TEST_KID,
  TEST_PRIVATE_PEM,
} from '../../../test/support/signing';
import { signJws } from './jws';
import { createPrivateKey } from 'node:crypto';

/**
 * Verificador INDEPENDIENTE (jose): resuelve la clave por `kid` en el llavero, fija el algoritmo
 * y exige `exp`. Es lo que hará el agente de la instancia (T-0008a).
 */
async function verify(token: string, keyring = loadKeyring()) {
  const header = decodeProtectedHeader(token);
  const entry = keyring.keys.find((k: any) => k.kid === header.kid);
  if (!entry || entry.status === 'revoked')
    throw new Error('kid desconocido o revocado');
  const key = await importJWK(
    { kty: 'OKP', crv: 'Ed25519', x: entry.publicKey },
    'EdDSA',
  );
  return jwtVerify(token, key, { algorithms: ['EdDSA'], issuer: 'platform' });
}
const loadKeyring = () => JSON.parse(readFileSync(TEST_KEYRING, 'utf8'));
const privateKey = (): KeyObject =>
  createPrivateKey(readFileSync(TEST_PRIVATE_PEM));
const payload = (extra: Record<string, unknown> = {}) => ({
  iss: 'platform',
  kid: TEST_KID,
  instanceId: 'i-1',
  seq: 1,
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 3600,
  ...extra,
});

describe('firma JWS EdDSA', () => {
  const token = () =>
    signJws(payload(), { kid: TEST_KID, privateKey: privateKey() });

  it('el verificador independiente acepta la firma y lee el payload', async () => {
    const { payload: p, protectedHeader } = await verify(token());
    expect(protectedHeader).toEqual({
      alg: 'EdDSA',
      typ: 'JWT',
      kid: TEST_KID,
    });
    expect(p.instanceId).toBe('i-1');
  });

  it('rechaza alg: none', async () => {
    const [, body] = token().split('.');
    const header = base64url.encode(
      JSON.stringify({ alg: 'none', kid: TEST_KID }),
    );
    await expect(verify(`${header}.${body}.`)).rejects.toThrow();
  });

  it('rechaza otro alg declarado en la cabecera', async () => {
    const [, body, sig] = token().split('.');
    const header = base64url.encode(
      JSON.stringify({ alg: 'HS256', kid: TEST_KID }),
    );
    await expect(verify(`${header}.${body}.${sig}`)).rejects.toThrow();
  });

  it('rechaza un kid desconocido y uno revocado', async () => {
    const other = signJws(payload(), { kid: 'otro', privateKey: privateKey() });
    await expect(verify(other)).rejects.toThrow(/kid/);
    const revoked = { keys: [{ ...loadKeyring().keys[0], status: 'revoked' }] };
    await expect(verify(token(), revoked)).rejects.toThrow(/revocado/);
  });

  it('rechaza una firma alterada y un payload alterado', async () => {
    const [h, b, s] = token().split('.');
    const flipped = s.slice(0, -2) + (s.endsWith('AA') ? 'BB' : 'AA');
    await expect(verify(`${h}.${b}.${flipped}`)).rejects.toThrow();
    const forged = base64url.encode(
      JSON.stringify(payload({ suspended: true })),
    );
    await expect(verify(`${h}.${forged}.${s}`)).rejects.toThrow();
  });

  it('rechaza una firma de otra clave', async () => {
    const { privateKey: stranger } = generateKeyPairSync('ed25519');
    const forged = signJws(payload(), { kid: TEST_KID, privateKey: stranger });
    await expect(verify(forged)).rejects.toThrow();
  });

  it('rechaza exp pasado', async () => {
    const past = Math.floor(Date.now() / 1000) - 10;
    const expired = signJws(payload({ exp: past }), {
      kid: TEST_KID,
      privateKey: privateKey(),
    });
    // Con jose transpilado por ts-jest el constructor de JWTExpired falla al instanciarse: basta con que rechace.
    await expect(verify(expired)).rejects.toBeDefined();
    await expect(verify(token())).resolves.toBeDefined();
  });

  it('el alg sale siempre de la constante, no del payload', async () => {
    const t = signJws(payload({ alg: 'none' }), {
      kid: TEST_KID,
      privateKey: privateKey(),
    });
    expect(decodeProtectedHeader(t).alg).toBe('EdDSA');
  });

  it('jose y node:crypto coinciden en el formato (compactVerify)', async () => {
    const key = await importJWK(
      { kty: 'OKP', crv: 'Ed25519', x: loadKeyring().keys[0].publicKey },
      'EdDSA',
    );
    await expect(compactVerify(token(), key)).resolves.toBeDefined();
    // Y al revés: lo que firma jose lo verifica el verificador de este test, no una función propia.
    const joseKey = await importJWK(
      { ...(privateKey().export({ format: 'jwk' }) as object) },
      'EdDSA',
    );
    const jwt = await new SignJWT({ iss: 'platform' })
      .setProtectedHeader({ alg: 'EdDSA', kid: TEST_KID })
      .setExpirationTime('1h')
      .sign(joseKey);
    await expect(verify(jwt)).resolves.toBeDefined();
  });
});
