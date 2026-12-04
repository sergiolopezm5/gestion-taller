import {
  findRecoveryHash,
  generateRecoveryCode,
  hashRecoveryCode,
} from './recovery-codes';
import { RateLimiter } from './rate-limiter';

describe('códigos de recuperación', () => {
  it('tienen formato xxxx-xxxx-xxxx-xxxx y se comparan sin mayúsculas ni guiones', () => {
    const code = generateRecoveryCode();
    expect(code).toMatch(/^[a-z2-7]{4}(-[a-z2-7]{4}){3}$/);
    const hashes = [
      hashRecoveryCode(generateRecoveryCode()),
      hashRecoveryCode(code),
    ];
    expect(
      findRecoveryHash(code.toUpperCase().replace(/-/g, ' '), hashes),
    ).toBe(hashes[1]);
    expect(findRecoveryHash('aaaa-bbbb-cccc-dddd', hashes)).toBeNull();
  });
});

describe('RateLimiter', () => {
  it('permite hasta el límite y luego devuelve la espera; reabre al acabar la ventana', () => {
    const limiter = new RateLimiter();
    for (let i = 0; i < 3; i++) expect(limiter.hit('k', 3, 1000, 0)).toBe(0);
    expect(limiter.hit('k', 3, 1000, 10)).toBe(1);
    expect(limiter.hit('otra', 3, 1000, 10)).toBe(0);
    expect(limiter.hit('k', 3, 1000, 1001)).toBe(0);
  });
});
