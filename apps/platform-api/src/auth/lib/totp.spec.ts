import { base32Decode, buildOtpauthUri, hotp, verifyTotp } from './totp';
import { base32Encode } from './base32';

// Vectores de RFC 6238 (Apéndice B), SHA1, secreto "12345678901234567890", 8 dígitos.
const RFC_SECRET = Buffer.from('12345678901234567890');
const RFC_VECTORS: Array<[number, string]> = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];

describe('TOTP (RFC 6238, SHA1)', () => {
  it.each(RFC_VECTORS)('vector T=%i -> %s', (time, expected) => {
    expect(hotp(RFC_SECRET, Math.floor(time / 30), 8)).toBe(expected);
  });

  const secret = base32Encode(RFC_SECRET);
  const now = 1111111109 * 1000; // paso 37037036
  const step = Math.floor(now / 30000);
  const codeFor = (s: number) => hotp(RFC_SECRET, s, 6);

  it('base32 ida y vuelta', () => {
    expect(base32Decode(secret).equals(RFC_SECRET)).toBe(true);
  });

  it('acepta el paso actual y ±1', () => {
    expect(verifyTotp(secret, codeFor(step), now)).toBe(step);
    expect(verifyTotp(secret, codeFor(step - 1), now)).toBe(step - 1);
    expect(verifyTotp(secret, codeFor(step + 1), now)).toBe(step + 1);
  });

  it('rechaza ±2 y formatos inválidos', () => {
    expect(verifyTotp(secret, codeFor(step - 2), now)).toBeNull();
    expect(verifyTotp(secret, codeFor(step + 2), now)).toBeNull();
    expect(verifyTotp(secret, '12345', now)).toBeNull();
    expect(verifyTotp(secret, 'abcdef', now)).toBeNull();
  });

  it('no reutiliza un paso ya consumido ni uno anterior', () => {
    expect(verifyTotp(secret, codeFor(step), now, step)).toBeNull();
    expect(verifyTotp(secret, codeFor(step - 1), now, step)).toBeNull();
    expect(verifyTotp(secret, codeFor(step + 1), now, step)).toBe(step + 1);
  });

  it('genera una URI otpauth con el issuer', () => {
    const uri = buildOtpauthUri('ABC', 'a@b.c', 'Mi App');
    expect(uri).toContain('otpauth://totp/Mi%20App:a%40b.c?');
    expect(uri).toContain('secret=ABC');
    expect(uri).toContain('issuer=Mi+App');
  });
});
