import { CallHandler, ExecutionContext, HttpException } from '@nestjs/common';
import { lastValueFrom, Observable, of, throwError } from 'rxjs';
import { AssistantRateLimitInterceptor } from './assistant-rate-limit.interceptor';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';

function setup(now = { t: 1_000_000 }) {
  const limiter = new AssistantRateLimiterService(() => now.t);
  const interceptor = new AssistantRateLimitInterceptor(limiter);
  const setHeader = jest.fn();
  const ctx = (userId = 'u1', tenantId = 't1') =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ user: { tenantId, userId } }),
        getResponse: () => ({ setHeader }),
      }),
    }) as unknown as ExecutionContext;
  const ok: CallHandler = { handle: () => of({ id: 'draft' }) };
  return { now, limiter, interceptor, setHeader, ctx, ok };
}

const status = (e: unknown) => (e as HttpException).getStatus();

describe('AssistantRateLimitInterceptor', () => {
  it('deja pasar 10 peticiones por minuto y la 11 da 429 con Retry-After', async () => {
    const { interceptor, ctx, ok, setHeader, now } = setup();
    for (let i = 0; i < 10; i++) {
      await lastValueFrom(interceptor.intercept(ctx(), ok));
      now.t += 1000; // 1 s entre peticiones
    }
    let error: unknown;
    try {
      interceptor.intercept(ctx(), ok);
    } catch (e) {
      error = e;
    }
    expect(status(error)).toBe(429);
    // La primera marca fue hace 10 s: quedan 50 s.
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '50');
    expect((error as HttpException).getResponse()).toMatchObject({
      statusCode: 429,
      retryAfterSeconds: 50,
    });
  });

  it('pasado el minuto vuelve a admitir peticiones', async () => {
    const { interceptor, ctx, ok, now } = setup();
    for (let i = 0; i < 10; i++)
      await lastValueFrom(interceptor.intercept(ctx(), ok));
    expect(() => interceptor.intercept(ctx(), ok)).toThrow(HttpException);
    now.t += 60_001;
    await expect(
      lastValueFrom(interceptor.intercept(ctx(), ok)),
    ).resolves.toEqual({ id: 'draft' });
  });

  it('el límite es por usuario: otro usuario del mismo taller no se ve afectado', async () => {
    const { interceptor, ctx, ok } = setup();
    for (let i = 0; i < 10; i++)
      await lastValueFrom(interceptor.intercept(ctx('u1'), ok));
    expect(() => interceptor.intercept(ctx('u1'), ok)).toThrow(HttpException);
    await expect(
      lastValueFrom(interceptor.intercept(ctx('u2'), ok)),
    ).resolves.toBeDefined();
  });

  it('libera el "en curso" también si el handler lanza', async () => {
    const { interceptor, ctx, limiter } = setup();
    const boom: CallHandler = {
      handle: () => throwError(() => new Error('fallo del handler')),
    };
    await expect(
      lastValueFrom(interceptor.intercept(ctx(), boom)),
    ).rejects.toThrow('fallo del handler');
    // Si no se hubiera liberado, esto daría IN_FLIGHT.
    const next = limiter.tryAcquire('t1', 'u1');
    expect(next.ok).toBe(true);
  });

  it('mientras una petición sigue en curso, la segunda del mismo usuario da 429 (1 s)', async () => {
    const { interceptor, ctx, ok, setHeader } = setup();
    // Reservar sin suscribir mantiene el cupo ocupado (handler aún no terminado).
    const held = interceptor.intercept(ctx('u9'), ok);
    let error: unknown;
    try {
      interceptor.intercept(ctx('u9'), ok);
    } catch (e) {
      error = e;
    }
    expect(status(error)).toBe(429);
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '1');
    await lastValueFrom(held); // al terminar se libera
    await expect(
      lastValueFrom(interceptor.intercept(ctx('u9'), ok)),
    ).resolves.toBeDefined();
  });

  it('la cancelación del cliente (unsubscribe) también libera', async () => {
    const { interceptor, ctx, limiter } = setup();
    const never: CallHandler = {
      handle: () => new Observable(() => undefined),
    };
    const sub = interceptor.intercept(ctx(), never).subscribe();
    expect(limiter.tryAcquire('t1', 'u1')).toMatchObject({
      ok: false,
      reason: 'IN_FLIGHT',
    });
    sub.unsubscribe();
    expect(limiter.tryAcquire('t1', 'u1').ok).toBe(true);
  });

  it('límite diario del taller: 1.000 peticiones y la siguiente da 429 de taller', async () => {
    const { interceptor, ctx, ok, now } = setup();
    // 100 usuarios x 10 peticiones, espaciadas para no chocar con el límite por minuto.
    for (let u = 0; u < 100; u++) {
      for (let i = 0; i < 10; i++) {
        await lastValueFrom(interceptor.intercept(ctx(`u${u}`), ok));
      }
      now.t += 1000;
    }
    let error: unknown;
    try {
      interceptor.intercept(ctx('u-nuevo'), ok);
    } catch (e) {
      error = e;
    }
    expect(status(error)).toBe(429);
    expect((error as HttpException).getResponse()).toMatchObject({
      message: 'El taller ha alcanzado el límite diario del asistente.',
    });
  });
});
