import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { ASSISTANT_LIMITS } from './lib/assistant-limits';
import { AssistantRateLimitException } from './lib/rate-limit.exception';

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

  describe('cupo de búsquedas (lookup)', () => {
    it('la petición 61 del minuto lanza 429 con Retry-After y se libera pasado el minuto', () => {
      for (let i = 0; i < ASSISTANT_LIMITS.LOOKUP_PER_MINUTE; i++) {
        limiter.acquireLookup('t1', 'u1');
        t += 10;
      }
      let err: AssistantRateLimitException | undefined;
      try {
        limiter.acquireLookup('t1', 'u1');
      } catch (e) {
        err = e as AssistantRateLimitException;
      }
      expect(err).toBeInstanceOf(AssistantRateLimitException);
      expect(err?.reason).toBe('LOOKUP_MINUTE');
      expect(err?.getStatus()).toBe(429);
      expect(err?.getResponse()).toMatchObject({
        statusCode: 429,
        message: expect.any(String),
        retryAfterSeconds: expect.any(Number),
      });
      expect(err?.retryAfterSeconds).toBeGreaterThan(0);
      expect(err?.retryAfterSeconds).toBeLessThanOrEqual(60);
      // otro usuario no se ve afectado
      expect(() => limiter.acquireLookup('t1', 'u2')).not.toThrow();
      t += ASSISTANT_LIMITS.MINUTE_MS;
      expect(() => limiter.acquireLookup('t1', 'u1')).not.toThrow();
    });

    it('es independiente del cupo de borradores y no bloquea por petición en curso', () => {
      const draft = limiter.tryAcquire('t1', 'u1');
      expect(draft.ok).toBe(true);
      expect(() => limiter.acquireLookup('t1', 'u1')).not.toThrow();
      expect(() => limiter.acquireLookup('t1', 'u1')).not.toThrow();
      if ('release' in draft) draft.release();
      for (let i = 0; i < ASSISTANT_LIMITS.LOOKUP_PER_MINUTE; i++)
        try {
          limiter.acquireLookup('t1', 'u1');
        } catch {
          /* agotado */
        }
      expect(hit('t1', 'u1').ok).toBe(true);
    });
  });
});
