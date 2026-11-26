import { randomBytes } from 'node:crypto';
import { decryptSecret, encryptSecret } from './secret-box';

describe('secret-box (AES-256-GCM)', () => {
  const key = randomBytes(32);

  it('cifra y descifra', () => {
    const boxed = encryptSecret(key, 'JBSWY3DPEHPK3PXP', 'user-1');
    expect(boxed).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret(key, boxed, 'user-1')).toBe('JBSWY3DPEHPK3PXP');
  });

  it('usa un IV distinto cada vez', () => {
    expect(encryptSecret(key, 'x', 'a')).not.toBe(encryptSecret(key, 'x', 'a'));
  });

  it('detecta manipulación del texto, de la etiqueta y del formato', () => {
    const [v, iv, tag, data] = encryptSecret(key, 'secreto', 'a').split('.');
    const flip = (b64: string) => {
      const buf = Buffer.from(b64, 'base64url');
      buf[0] ^= 1;
      return buf.toString('base64url');
    };
    expect(() =>
      decryptSecret(key, [v, iv, tag, flip(data)].join('.'), 'a'),
    ).toThrow();
    expect(() =>
      decryptSecret(key, [v, iv, flip(tag), data].join('.'), 'a'),
    ).toThrow();
    expect(() => decryptSecret(key, 'v2.a.b.c', 'a')).toThrow();
  });

  it('falla con otra clave o con otro dueño (aad)', () => {
    const boxed = encryptSecret(key, 'secreto', 'user-1');
    expect(() => decryptSecret(randomBytes(32), boxed, 'user-1')).toThrow();
    expect(() => decryptSecret(key, boxed, 'user-2')).toThrow();
  });
});
