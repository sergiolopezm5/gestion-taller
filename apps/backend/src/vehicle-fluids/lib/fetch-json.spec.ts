import { FluidsLimiterService } from '../fluids-limiter.service';
import { fetchText } from './fetch-json';
import { FLUIDS_LIMITS } from './fluid-profile.types';

describe('fetch-json: plazo y tope del cuerpo (T-0074)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const hanging = () =>
    new Response(
      new ReadableStream<Uint8Array>({
        pull: () => new Promise<void>(() => undefined),
      }),
    );

  it('un cuerpo a goteo da TIMEOUT a los 8 s y libera el hueco del limitador', async () => {
    jest.useFakeTimers();
    jest.spyOn(global, 'fetch').mockResolvedValue(hanging());
    const limiter = new FluidsLimiterService();
    const outcome = limiter
      .run('t1', () => fetchText('https://x.test', {}))
      .catch((e: { kind?: string }) => e.kind);
    await jest.advanceTimersByTimeAsync(FLUIDS_LIMITS.TIMEOUT_MS + 1);
    await expect(outcome).resolves.toBe('TIMEOUT');
    // el hueco (1 por taller) vuelve a estar libre
    await expect(limiter.run('t1', async () => 'libre')).resolves.toBe('libre');
  });

  it('un cuerpo que pasa el tope da BAD_RESPONSE sin leerlo entero', async () => {
    const big = new Uint8Array(1_000_000);
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(big);
      },
    });
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(body));
    await expect(fetchText('https://x.test', {})).rejects.toMatchObject({
      kind: 'BAD_RESPONSE',
    });
    expect(pulls).toBeLessThan(10);
  });
});
