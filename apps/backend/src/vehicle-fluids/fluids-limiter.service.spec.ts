import { FluidsRateLimitException } from './fluids-rate-limit.exception';
import { FluidsLimiterService } from './fluids-limiter.service';

const HOUR = 3_600_000;

describe('FluidsLimiterService', () => {
  describe('cupo por taller', () => {
    let now: number;
    let limiter: FluidsLimiterService;
    beforeEach(() => {
      now = 1_000_000_000;
      limiter = new FluidsLimiterService(() => now);
    });

    it('permite 30 operaciones por hora y la 31 da 429 con retryAfterSeconds', () => {
      for (let i = 0; i < 30; i++) limiter.acquire('t1');
      let error: unknown;
      try {
        limiter.acquire('t1');
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(FluidsRateLimitException);
      const ex = error as FluidsRateLimitException;
      expect(ex.getStatus()).toBe(429);
      expect(ex.retryAfterSeconds).toBe(3600);
      expect(ex.getResponse()).toMatchObject({ code: 'FLUIDS_RATE_LIMITED' });
    });

    it('otro taller no se ve afectado', () => {
      for (let i = 0; i < 30; i++) limiter.acquire('t1');
      expect(() => limiter.acquire('t2')).not.toThrow();
    });

    it('la ventana se libera con el reloj y retryAfter baja con el tiempo', () => {
      for (let i = 0; i < 30; i++) limiter.acquire('t1');
      now += 10 * 60_000;
      try {
        limiter.acquire('t1');
        throw new Error('debía lanzar');
      } catch (e) {
        expect((e as FluidsRateLimitException).retryAfterSeconds).toBe(3000);
      }
      now += HOUR - 10 * 60_000 + 1;
      expect(() => limiter.acquire('t1')).not.toThrow();
    });

    it('lo rechazado no consume cupo (ventana deslizante)', () => {
      for (let i = 0; i < 30; i++) limiter.acquire('t1');
      for (let i = 0; i < 5; i++) expect(() => limiter.acquire('t1')).toThrow();
      now += HOUR + 1;
      for (let i = 0; i < 30; i++) limiter.acquire('t1');
      expect(() => limiter.acquire('t1')).toThrow(FluidsRateLimitException);
    });
  });

  describe('concurrencia global', () => {
    it('como mucho 2 ejecuciones a la vez y el resto espera en cola', async () => {
      const limiter = new FluidsLimiterService();
      let active = 0;
      let peak = 0;
      const gates: Array<() => void> = [];
      const task = () =>
        limiter.run(async () => {
          active++;
          peak = Math.max(peak, active);
          await new Promise<void>((r) => gates.push(r));
          active--;
        });
      const all = [task(), task(), task(), task(), task()];
      await new Promise((r) => setImmediate(r));
      expect(active).toBe(2);
      while (gates.length) {
        gates.shift()!();
        await new Promise((r) => setImmediate(r));
      }
      await Promise.all(all);
      expect(peak).toBe(2);
      expect(active).toBe(0);
    });

    it('un fallo libera el hueco para el siguiente', async () => {
      const limiter = new FluidsLimiterService();
      await expect(
        limiter.run(() => Promise.reject(new Error('x'))),
      ).rejects.toThrow('x');
      await expect(limiter.run(async () => 1)).resolves.toBe(1);
      await expect(limiter.run(async () => 2)).resolves.toBe(2);
      await expect(limiter.run(async () => 3)).resolves.toBe(3);
    });
  });
});

describe('FluidsLimiterService: semáforo de imágenes (T-0084)', () => {
  it('una descarga a la vez y cola de 8; con la cola llena imageQueueFull', async () => {
    const limiter = new FluidsLimiterService();
    const releases: Array<() => void> = [];
    let active = 0;
    let maxActive = 0;
    const job = () =>
      limiter.runImage(
        () =>
          new Promise<void>((resolve) => {
            active += 1;
            maxActive = Math.max(maxActive, active);
            releases.push(() => {
              active -= 1;
              resolve();
            });
          }),
      );
    expect(limiter.imageQueueFull()).toBe(false);
    const jobs = Array.from({ length: 9 }, () => job());
    await new Promise((r) => setImmediate(r));
    expect(releases).toHaveLength(1);
    expect(limiter.imageQueueFull()).toBe(true);
    // lookup/select siguen teniendo sus propios huecos
    await expect(limiter.run(async () => 'ok')).resolves.toBe('ok');
    for (let i = 0; i < 9; i++) {
      releases[i]();
      await new Promise((r) => setImmediate(r));
    }
    await Promise.all(jobs);
    expect(maxActive).toBe(1);
    expect(limiter.imageQueueFull()).toBe(false);
  });
});
