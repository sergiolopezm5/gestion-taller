import {
  GhostLockouts,
  lockedUntilFor,
  lockoutDelayMs,
  retryAfterSeconds,
} from './lockout';

const MIN = 60_000;

describe('lockout', () => {
  it('no bloquea por debajo de 5 fallos', () => {
    for (let i = 0; i < 5; i++) expect(lockoutDelayMs(i)).toBe(0);
  });

  it('desde el 5.º fallo espera 1 min y se duplica hasta 1 h', () => {
    expect(lockoutDelayMs(5)).toBe(MIN);
    expect(lockoutDelayMs(6)).toBe(2 * MIN);
    expect(lockoutDelayMs(7)).toBe(4 * MIN);
    expect(lockoutDelayMs(10)).toBe(32 * MIN);
    expect(lockoutDelayMs(11)).toBe(60 * MIN);
    expect(lockoutDelayMs(500)).toBe(60 * MIN);
  });

  it('calcula la fecha de desbloqueo y los segundos restantes', () => {
    const now = new Date('2026-01-01T10:00:00Z');
    expect(lockedUntilFor(4, now)).toBeNull();
    const until = lockedUntilFor(6, now);
    expect(until.toISOString()).toBe('2026-01-01T10:02:00.000Z');
    expect(retryAfterSeconds(until, now)).toBe(120);
    expect(retryAfterSeconds(until, new Date(until.getTime() + 1))).toBe(0);
    expect(retryAfterSeconds(null, now)).toBe(0);
  });

  it('bloquea emails inexistentes igual que los reales y acota la memoria', () => {
    const now = new Date('2026-01-01T10:00:00Z');
    const ghosts = new GhostLockouts(2);
    for (let i = 0; i < 4; i++) ghosts.registerFailure('a@b.c', now);
    expect(ghosts.lockedUntil('a@b.c', now)).toBeNull();
    ghosts.registerFailure('a@b.c', now);
    expect(ghosts.lockedUntil('a@b.c', now)).not.toBeNull();
    expect(
      ghosts.lockedUntil('a@b.c', new Date(now.getTime() + 2 * MIN)),
    ).toBeNull();
    ghosts.registerFailure('b@b.c', now);
    ghosts.registerFailure('c@b.c', now); // expulsa a@b.c
    expect(ghosts.lockedUntil('a@b.c', now)).toBeNull();
  });
});
