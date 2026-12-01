import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { ASSISTANT_LIMITS } from './lib/assistant-limits';

describe('AssistantRateLimiterService', () => {
  let t: number;
  let limiter: AssistantRateLimiterService;

  beforeEach(() => {
    t = 1_000_000;
    limiter = new AssistantRateLimiterService(() => t);
  });

  /** Una petición completa: reserva y libera. */
  const hit = (tenant = 't1', user = 'u1') => {
    const r = limiter.tryAcquire(tenant, user);
    if ('release' in r) r.release();
    return r;
  };

  it('rechaza la petición 11 del minuto con Retry-After y la libera pasado el minuto', () => {
    for (let i = 0; i < ASSISTANT_LIMITS.USER_PER_MINUTE; i++) {
      expect(hit().ok).toBe(true);
      t += 100;
    }
    const denied = hit();
    expect(denied).toMatchObject({ ok: false, reason: 'USER_MINUTE' });
    expect(
      (denied as { retryAfterSeconds: number }).retryAfterSeconds,
    ).toBeGreaterThan(0);
    expect(
      (denied as { retryAfterSeconds: number }).retryAfterSeconds,
    ).toBeLessThanOrEqual(60);
    t += ASSISTANT_LIMITS.MINUTE_MS;
    expect(hit().ok).toBe(true);
  });

  it('solo una petición en curso por usuario', () => {
    const first = limiter.tryAcquire('t1', 'u1');
    expect(first.ok).toBe(true);
    expect(limiter.tryAcquire('t1', 'u1')).toMatchObject({
      ok: false,
      reason: 'IN_FLIGHT',
    });
    expect(limiter.tryAcquire('t1', 'u2').ok).toBe(true);
    if ('release' in first) first.release();
    expect(limiter.tryAcquire('t1', 'u1').ok).toBe(true);
  });

  it('200 al día por usuario', () => {
    for (let i = 0; i < ASSISTANT_LIMITS.USER_PER_DAY; i++) {
      expect(hit().ok).toBe(true);
      t += 10_000;
    }
    expect(hit()).toMatchObject({ ok: false, reason: 'USER_DAY' });
    t += ASSISTANT_LIMITS.DAY_MS;
    expect(hit().ok).toBe(true);
  });

  it('1.000 al día por taller, repartidas entre usuarios', () => {
    let n = 0;
    for (let user = 0; n < ASSISTANT_LIMITS.TENANT_PER_DAY; user++) {
      for (
        let i = 0;
        i < ASSISTANT_LIMITS.USER_PER_DAY &&
        n < ASSISTANT_LIMITS.TENANT_PER_DAY;
        i++, n++
      ) {
        expect(hit('t1', `u${user}`).ok).toBe(true);
        t += 8_000;
      }
    }
    expect(hit('t1', 'otro')).toMatchObject({
      ok: false,
      reason: 'TENANT_DAY',
    });
    expect(hit('t2', 'otro').ok).toBe(true);
  });

  it('las peticiones rechazadas no consumen cupo y release es idempotente', () => {
    const first = limiter.tryAcquire('t1', 'u1');
    limiter.tryAcquire('t1', 'u1');
    if ('release' in first) {
      first.release();
      first.release();
    }
    expect(limiter.tryAcquire('t1', 'u1').ok).toBe(true);
  });
});
