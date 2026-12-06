import {
  ipLimitKey,
  LogoRateLimitException,
  LogoUploadRateLimiter,
  PublicPwaRateLimiter,
} from './rate-limiters';
import { Lru } from './lru';
import {
  LOGO_QUEUE_MAX,
  LogoProcessingGate,
  SerialQueue,
} from './serial-queue';

describe('LogoUploadRateLimiter', () => {
  it('10 subidas por hora y usuario; la 11.ª → 429 con Retry-After', () => {
    const limiter = new LogoUploadRateLimiter();
    let now = 1_000_000;
    limiter.now = () => now;
    for (let i = 0; i < 10; i++) limiter.acquire('t1', 'u1');
    let error: unknown;
    try {
      limiter.acquire('t1', 'u1');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(LogoRateLimitException);
    expect((error as LogoRateLimitException).getStatus()).toBe(429);
    expect((error as LogoRateLimitException).retryAfterSeconds).toBe(3600);
    // Otro usuario y otro taller no comparten cupo.
    expect(() => limiter.acquire('t1', 'u2')).not.toThrow();
    expect(() => limiter.acquire('t2', 'u1')).not.toThrow();
    // Pasada la hora, vuelve a haber cupo.
    now += 3600_001;
    expect(() => limiter.acquire('t1', 'u1')).not.toThrow();
  });
});

describe('ipLimitKey', () => {
  it('IPv4 tal cual y IPv4 mapeada en IPv6', () => {
    expect(ipLimitKey('203.0.113.9')).toBe('203.0.113.9');
    expect(ipLimitKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(ipLimitKey(undefined)).toBe('unknown');
  });

  it('dos IPv6 del mismo /64 comparten clave; de otro /64, no', () => {
    const a = ipLimitKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
    const b = ipLimitKey('2001:db8:1:2:1::9');
    expect(a).toBe(b);
    expect(ipLimitKey('2001:db8:1:3::1')).not.toBe(a);
    expect(ipLimitKey('2001:DB8:1:2::1')).toBe(a);
    expect(ipLimitKey('::1')).toBe('0:0:0:0::/64');
  });
});

describe('PublicPwaRateLimiter', () => {
  const make = (maxEntries?: number) => {
    const limiter = new PublicPwaRateLimiter();
    const clock = { now: 5_000_000 };
    limiter.now = () => clock.now;
    if (maxEntries) limiter.maxEntries = maxEntries;
    return { limiter, clock };
  };

  it('120 por minuto; la 121.ª → no ok con Retry-After', () => {
    const { limiter, clock } = make();
    for (let i = 0; i < 120; i++)
      expect(limiter.check('198.51.100.1')).toEqual({ ok: true });
    clock.now += 10_000;
    expect(limiter.check('198.51.100.1')).toEqual({
      ok: false,
      retryAfterSeconds: 50,
    });
    expect(limiter.check('198.51.100.2')).toEqual({ ok: true });
    clock.now += 50_000;
    expect(limiter.check('198.51.100.1')).toEqual({ ok: true });
  });

  it('dos IPv6 del mismo /64 comparten contador', () => {
    const { limiter } = make();
    for (let i = 0; i < 120; i++) limiter.check('2001:db8::1');
    expect(limiter.check('2001:db8::ffff')).toMatchObject({ ok: false });
  });

  it('el mapa no pasa de su tope, expulsa primero las caducadas y no se vacía entero', () => {
    const { limiter, clock } = make(5);
    for (let i = 0; i < 5; i++) {
      limiter.check(`10.0.0.${i}`);
      clock.now += 1_000;
    }
    expect(limiter.size).toBe(5);
    // 0 y 1 caducan (más de 60 s); 2, 3 y 4 siguen vigentes.
    clock.now += 57_500;
    limiter.check('10.0.1.1');
    expect(limiter.size).toBeLessThanOrEqual(5);
    expect(limiter.size).toBeGreaterThan(1);
    // Sin caducadas, se expulsa la más antigua, no todas.
    for (let i = 0; i < 20; i++) limiter.check(`10.0.2.${i}`);
    expect(limiter.size).toBe(5);
  });
});

describe('Lru', () => {
  it('expulsa la menos usada al pasar del tope', () => {
    const lru = new Lru<number>(2);
    lru.set('a', 1);
    lru.set('b', 2);
    lru.get('a');
    lru.set('c', 3);
    expect(lru.get('b')).toBeUndefined();
    expect(lru.get('a')).toBe(1);
    expect(lru.get('c')).toBe(3);
    expect(lru.size).toBe(2);
  });
});

describe('SerialQueue', () => {
  it('ejecuta las tareas una detrás de otra y un fallo no bloquea la cola', async () => {
    const queue = new SerialQueue();
    const events: string[] = [];
    const task =
      (name: string, ms: number, fail = false) =>
      () =>
        new Promise<string>((resolve, reject) => {
          events.push(`${name}:start`);
          setTimeout(() => {
            events.push(`${name}:end`);
            if (fail) reject(new Error(name));
            else resolve(name);
          }, ms);
        });
    const results = await Promise.allSettled([
      queue.run(task('a', 30)),
      queue.run(task('b', 5, true)),
      queue.run(task('c', 1)),
    ]);
    expect(events).toEqual([
      'a:start',
      'a:end',
      'b:start',
      'b:end',
      'c:start',
      'c:end',
    ]);
    expect(results.map((r) => r.status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
    ]);
  });
});

describe('LogoProcessingGate (SEC-36, T-0039)', () => {
  const deferred = () => {
    let resolve!: () => void;
    let reject!: (e: Error) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
  const statusOf = (fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      return {
        status: (error as any).getStatus(),
        retryAfter: (error as any).retryAfterSeconds,
      };
    }
    return null;
  };

  it('tope por defecto de 8 trabajos', () => {
    expect(LOGO_QUEUE_MAX).toBe(8);
  });

  it('un taller con un logo en curso o en espera → 429; otro taller entra', async () => {
    const gate = new LogoProcessingGate(4);
    const job = deferred();
    const running = gate.run('t1', () => job.promise);
    expect(statusOf(() => gate.assertAvailable('t1'))).toEqual({
      status: 429,
      retryAfter: 10,
    });
    expect(statusOf(() => gate.assertAvailable('t2'))).toBeNull();
    job.resolve();
    await running;
    expect(statusOf(() => gate.assertAvailable('t1'))).toBeNull();
  });

  it('cola llena → 503 con Retry-After; se libera al terminar, también si la tarea falla', async () => {
    const gate = new LogoProcessingGate(2);
    const a = deferred();
    const b = deferred();
    const ra = gate.run('t1', () => a.promise);
    const rb = gate.run('t2', () => b.promise);
    expect(statusOf(() => gate.assertAvailable('t3'))).toEqual({
      status: 503,
      retryAfter: 10,
    });
    expect(() => gate.run('t3', async () => 'x')).toThrow();
    a.reject(new Error('sharp'));
    await expect(ra).rejects.toThrow('sharp');
    expect(statusOf(() => gate.assertAvailable('t1'))).toBeNull();
    b.resolve();
    await rb;
    await expect(gate.run('t3', async () => 'ok')).resolves.toBe('ok');
  });
});

describe('ipLimitKey formas hostiles', () => {
  it('mismas /64 escritas de formas distintas dan la misma clave', () => {
    const k = ipLimitKey('2001:db8:1:2::1');
    expect(ipLimitKey('2001:0DB8:1:2:ffff:ffff:ffff:ffff')).toBe(k);
    expect(ipLimitKey('2001:db8:1:2:0:0:0:5')).toBe(k);
    expect(ipLimitKey('2001:db8:1:2::')).toBe(k);
    expect(ipLimitKey('2001:db8:1:3::1')).not.toBe(k);
  });
  it('sin IP o vacía comparte la clave "unknown"; IPv4 mapeada = IPv4', () => {
    expect(ipLimitKey(undefined)).toBe('unknown');
    expect(ipLimitKey('  ')).toBe('unknown');
    expect(ipLimitKey('::ffff:198.51.100.7')).toBe(ipLimitKey('198.51.100.7'));
  });
});
