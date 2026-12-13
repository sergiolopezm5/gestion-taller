import {
  loginLockedUntilFor,
  loginLockoutDelayMs,
  loginRetryAfterSeconds,
  maskEmail,
} from './login-lockout';

const MIN = 60_000;

describe('loginLockoutDelayMs', () => {
  it('sin espera por debajo del 10.º fallo', () => {
    expect(loginLockoutDelayMs(0)).toBe(0);
    expect(loginLockoutDelayMs(9)).toBe(0);
  });

  it('1 min en el 10.º y se duplica hasta el tope de 15 min', () => {
    expect([10, 11, 12, 13, 14, 15, 100].map(loginLockoutDelayMs)).toEqual([
      MIN,
      2 * MIN,
      4 * MIN,
      8 * MIN,
      15 * MIN,
      15 * MIN,
      15 * MIN,
    ]);
  });
});

describe('loginLockedUntilFor / loginRetryAfterSeconds', () => {
  const now = new Date('2026-01-01T10:00:00Z');

  it('null sin bloqueo y fecha futura con él', () => {
    expect(loginLockedUntilFor(9, now)).toBeNull();
    expect(loginLockedUntilFor(10, now)).toEqual(new Date(now.getTime() + MIN));
  });

  it('segundos restantes, redondeando hacia arriba, y 0 si ya pasó', () => {
    expect(loginRetryAfterSeconds(new Date(now.getTime() + 1500), now)).toBe(2);
    expect(loginRetryAfterSeconds(null, now)).toBe(0);
    expect(loginRetryAfterSeconds(new Date(now.getTime() - 1), now)).toBe(0);
  });
});

describe('maskEmail', () => {
  it('oculta casi todo', () => {
    expect(maskEmail('Juan@Dominio.es')).toBe('j***@d***.es');
    expect(maskEmail('x@localhost')).toBe('x***@l***');
    expect(maskEmail('raro')).toBe('r***@***');
  });
});
