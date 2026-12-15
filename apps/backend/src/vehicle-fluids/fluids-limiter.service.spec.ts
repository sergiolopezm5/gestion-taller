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

  describe('concurrencia y reparto entre talleres (T-0074)', () => {
    const tick = () => new Promise((r) => setImmediate(r));

    /** Tarea que queda en curso hasta que el test llama a su `release`. */
    function gated(
      limiter: FluidsLimiterService,
      tenant: string,
      log: string[],
    ) {
      let release!: () => void;
      const started = { value: false };
      const promise = limiter.run(tenant, async () => {
        started.value = true;
        log.push(`start:${tenant}`);
        await new Promise<void>((r) => (release = r));
        log.push(`end:${tenant}`);
      });
      return { promise, release: () => release(), started };
    }

    it('un taller nunca tiene 2 llamadas activas aunque haya huecos globales', async () => {
      const limiter = new FluidsLimiterService();
      const log: string[] = [];
      const a = gated(limiter, 't1', log);
      const b = gated(limiter, 't1', log);
      await tick();
      expect(a.started.value).toBe(true);
      expect(b.started.value).toBe(false);
      a.release();
      await tick();
      expect(b.started.value).toBe(true);
      b.release();
      await Promise.all([a.promise, b.promise]);
    });

    it('2 talleres a la vez como mucho 2 en total; un tercero espera hueco', async () => {
      const limiter = new FluidsLimiterService();
      const log: string[] = [];
      const jobs = ['t1', 't2', 't3'].map((t) => gated(limiter, t, log));
      await tick();
      expect(jobs.map((j) => j.started.value)).toEqual([true, true, false]);
      jobs[0].release();
      await tick();
      expect(jobs[2].started.value).toBe(true);
      jobs[1].release();
      jobs[2].release();
      await Promise.all(jobs.map((j) => j.promise));
    });

    it('turno rotatorio: la primera de T2 sale en el siguiente hueco, no detrás de las de T1', async () => {
      const limiter = new FluidsLimiterService();
      const log: string[] = [];
      const t1 = [1, 2, 3, 4].map(() => gated(limiter, 't1', log));
      const t2 = gated(limiter, 't2', log);
      await tick();
      // T1 activa 1 y T2 activa 1 (hueco libre); T1 tiene 3 en cola
      expect(t2.started.value).toBe(true);
      t2.release();
      const t2b = gated(limiter, 't2', log);
      await tick();
      // T2 vuelve a entrar: hueco libre, sale sin esperar a las 3 de T1 en cola
      expect(t2b.started.value).toBe(true);
      expect(t1[1].started.value).toBe(false);
      t2b.release();
      for (const j of t1) {
        await tick();
        j.release();
      }
      await Promise.all([...t1, t2, t2b].map((j) => j.promise));
    });

    it('al liberar un hueco con colas de varios talleres, se alterna entre ellos', async () => {
      const limiter = new FluidsLimiterService();
      const log: string[] = [];
      const first = gated(limiter, 'a', log);
      const second = gated(limiter, 'b', log);
      const queued = [
        gated(limiter, 'a', log),
        gated(limiter, 'a', log),
        gated(limiter, 'b', log),
        gated(limiter, 'b', log),
      ];
      await tick();
      const all = [first, second, ...queued];
      const order: string[] = [];
      for (const j of all) {
        await tick();
        j.release();
        await tick();
      }
      await Promise.all(all.map((j) => j.promise));
      order.push(...log.filter((l) => l.startsWith('start:')));
      expect(order).toEqual([
        'start:a',
        'start:b',
        'start:a',
        'start:b',
        'start:a',
        'start:b',
      ]);
    });

    it('cola por taller llena (3): la siguiente se rechaza al momento como UNAVAILABLE', async () => {
      const limiter = new FluidsLimiterService();
      const log: string[] = [];
      const jobs = [0, 1, 2, 3].map(() => gated(limiter, 't1', log)); // 1 activa + 3 en cola
      await tick();
      await expect(limiter.run('t1', async () => 'x')).rejects.toMatchObject({
        kind: 'UNAVAILABLE',
      });
      // otro taller no se ve afectado
      await expect(limiter.run('t2', async () => 'ok')).resolves.toBe('ok');
      for (const j of jobs) {
        await tick();
        j.release();
      }
      await Promise.all(jobs.map((j) => j.promise));
    });

    it('esperar más de 10 s en cola da TIMEOUT, sale de la cola y no se ejecuta', async () => {
      jest.useFakeTimers();
      try {
        const limiter = new FluidsLimiterService();
        const log: string[] = [];
        const busy = [gated(limiter, 'a', log), gated(limiter, 'b', log)];
        let ran = false;
        const waiting = limiter.run('c', async () => {
          ran = true;
        });
        const outcome = waiting.then(
          () => 'ok',
          (e: { kind?: string }) => e.kind,
        );
        await jest.advanceTimersByTimeAsync(9_999);
        busy[0].release();
        // el hueco llega a tiempo: se ejecuta
        await expect(outcome).resolves.toBe('ok');
        expect(ran).toBe(true);

        busy[1].release();
        const b2 = gated(limiter, 'a', log);
        const b3 = gated(limiter, 'b', log);
        let ran2 = false;
        const late = limiter.run('c', async () => {
          ran2 = true;
        });
        const lateOutcome = late.then(
          () => 'ok',
          (e: { kind?: string }) => e.kind,
        );
        await jest.advanceTimersByTimeAsync(10_001);
        await expect(lateOutcome).resolves.toBe('TIMEOUT');
        b2.release();
        b3.release();
        await jest.advanceTimersByTimeAsync(10);
        expect(ran2).toBe(false);
        // el hueco no se pierde: una nueva llamada sale
        await expect(limiter.run('c', async () => 'z')).resolves.toBe('z');
        await Promise.all([
          busy[0].promise,
          busy[1].promise,
          b2.promise,
          b3.promise,
        ]);
      } finally {
        jest.useRealTimers();
      }
    });

    it('un fallo libera el hueco para el siguiente', async () => {
      const limiter = new FluidsLimiterService();
      await expect(
        limiter.run('t1', () => Promise.reject(new Error('x'))),
      ).rejects.toThrow('x');
      await expect(limiter.run('t1', async () => 1)).resolves.toBe(1);
      await expect(limiter.run('t1', async () => 2)).resolves.toBe(2);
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
    await expect(limiter.run('t1', async () => 'ok')).resolves.toBe('ok');
    for (let i = 0; i < 9; i++) {
      releases[i]();
      await new Promise((r) => setImmediate(r));
    }
    await Promise.all(jobs);
    expect(maxActive).toBe(1);
    expect(limiter.imageQueueFull()).toBe(false);
  });
});
