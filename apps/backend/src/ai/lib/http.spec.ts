import { Logger } from '@nestjs/common';
import { AiProviderError } from '../ai.types';
import {
  AI_RETRY_BUDGET_MS,
  errorForStatus,
  fetchWithTimeout,
  requestAi,
} from './http';

describe('errorForStatus', () => {
  const cases: Array<[number, string]> = [
    [401, 'AUTH'],
    [403, 'AUTH'],
    [429, 'QUOTA'],
    [404, 'CONFIG'],
    [413, 'TOO_LARGE'],
    [415, 'UNSUPPORTED_AUDIO'],
    [500, 'UNAVAILABLE'],
    [502, 'UNAVAILABLE'],
    [503, 'UNAVAILABLE'],
    [504, 'UNAVAILABLE'],
    [418, 'UNAVAILABLE'],
  ];
  it.each(cases)('estado %i -> %s', (status, kind) => {
    expect(errorForStatus(status).kind).toBe(kind);
  });

  it('400 con audio -> UNSUPPORTED_AUDIO; clave inválida -> AUTH', () => {
    expect(errorForStatus(400, '', { badRequestIsAudio: true }).kind).toBe(
      'UNSUPPORTED_AUDIO',
    );
    expect(errorForStatus(400, 'API_KEY_INVALID').kind).toBe('AUTH');
  });

  it('el mensaje nunca contiene el cuerpo', () => {
    for (const status of [400, 401, 429, 500, 502]) {
      expect(
        errorForStatus(status, 'SECRETO-del-cuerpo matrícula 1234 BCD').message,
      ).not.toMatch(/SECRETO|1234/);
    }
  });
});

describe('fetchWithTimeout', () => {
  afterEach(() => jest.restoreAllMocks());

  it('no sigue redirecciones (redirect: error) aunque el llamante pida otra cosa (SEC-34)', async () => {
    const spy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{}'));
    await fetchWithTimeout('https://x.test', { redirect: 'follow' }, 100);
    expect(spy.mock.calls[0][1]).toMatchObject({ redirect: 'error' });
  });

  it('una redirección rechazada por fetch -> NETWORK', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('redirect'));
    await expect(
      fetchWithTimeout('https://x.test', {}, 100),
    ).rejects.toMatchObject({ kind: 'NETWORK' });
  });

  it('red -> NETWORK', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('boom'));
    await expect(
      fetchWithTimeout('https://x.test', {}, 100),
    ).rejects.toMatchObject({ kind: 'NETWORK' });
  });

  it('aborto -> TIMEOUT', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockImplementation(
        (_url, init) =>
          new Promise((_res, rej) =>
            (init as RequestInit).signal?.addEventListener('abort', () =>
              rej(Object.assign(new Error('a'), { name: 'AbortError' })),
            ),
          ),
      );
    await expect(
      fetchWithTimeout('https://x.test', {}, 5),
    ).rejects.toMatchObject({ kind: 'TIMEOUT' });
  });
});

describe('requestAi', () => {
  const res = (status: number, body = '{}', headers?: HeadersInit) =>
    Promise.resolve(new Response(body, { status, headers }));
  const read = (body: string) => (JSON.parse(body) as { ok: number }).ok;
  const run = (extra: Partial<Parameters<typeof requestAi<number>>[0]> = {}) =>
    requestAi<number>({
      url: 'https://x.test',
      init: { method: 'POST' },
      label: 'TEST',
      read,
      ...extra,
    });
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  /** Lanza la petición y deja correr los temporizadores hasta que acabe. */
  async function settle(promise: Promise<number>) {
    const outcome = promise.then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    await jest.advanceTimersByTimeAsync(AI_RETRY_BUDGET_MS + 5000);
    return outcome;
  }

  it('503, 503, 200 -> éxito al tercer intento', async () => {
    fetchMock
      .mockReturnValueOnce(res(503))
      .mockReturnValueOnce(res(503))
      .mockReturnValueOnce(res(200, '{"ok":7}'));
    await expect(settle(run())).resolves.toEqual({ value: 7 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('4 x 503 -> UNAVAILABLE con attempts = 4', async () => {
    fetchMock.mockImplementation(() => res(503));
    const { error } = (await settle(run())) as { error: AiProviderError };
    expect(error).toMatchObject({
      kind: 'UNAVAILABLE',
      status: 503,
      attempts: 4,
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('401 -> un solo intento', async () => {
    fetchMock.mockImplementation(() => res(401));
    const { error } = (await settle(run())) as { error: AiProviderError };
    expect(error).toMatchObject({ kind: 'AUTH', attempts: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('429 con Retry-After: 1 -> 2 intentos; sin cabecera no se reintenta', async () => {
    fetchMock
      .mockReturnValueOnce(res(429, '{}', { 'Retry-After': '1' }))
      .mockReturnValueOnce(res(200, '{"ok":1}'));
    await expect(settle(run())).resolves.toEqual({ value: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset();
    fetchMock.mockImplementation(() => res(429));
    const { error } = (await settle(run())) as { error: AiProviderError };
    expect(error.kind).toBe('QUOTA');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('429 con Retry-After largo no se reintenta; con corto, solo una vez', async () => {
    fetchMock.mockImplementation(() => res(429, '{}', { 'Retry-After': '30' }));
    await settle(run());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockImplementation(() => res(429, '{}', { 'Retry-After': '1' }));
    await settle(run());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('un 200 con JSON roto es BAD_RESPONSE y se reintenta', async () => {
    const broken = () => {
      throw new AiProviderError('roto', 'BAD_RESPONSE');
    };
    fetchMock
      .mockReturnValueOnce(res(200, 'no-json'))
      .mockReturnValueOnce(res(200, '{"ok":3}'));
    await expect(
      settle(
        run({
          read: (body) => {
            try {
              return read(body);
            } catch {
              return broken();
            }
          },
        }),
      ),
    ).resolves.toEqual({ value: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('maxAttempts: 1 -> un solo intento aunque sea un 503', async () => {
    fetchMock.mockImplementation(() => res(503));
    await settle(run({ maxAttempts: 1 }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('no reintenta lo que no es transitorio (EMPTY desde read, CONFIG 404)', async () => {
    fetchMock.mockImplementation(() => res(404));
    await settle(run());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockImplementation(() => res(200, '{"ok":1}'));
    await settle(
      run({
        read: () => {
          throw new AiProviderError('vacío', 'EMPTY');
        },
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('respeta el presupuesto total: con budgetMs corto no encadena intentos', async () => {
    fetchMock.mockImplementation(() => res(503));
    const started = Date.now();
    await settle(run({ budgetMs: 4000 }));
    // Tras ~500 ms de espera quedan ≥ MIN_ATTEMPT_MS (3 s); tras la siguiente (~1000 ms), no.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(Date.now() - started).toBeLessThanOrEqual(AI_RETRY_BUDGET_MS + 5000);
  });

  it('el timeout de cada intento se limita al presupuesto restante y un TIMEOUT sin margen no se reintenta', async () => {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_res, rej) =>
          (init as RequestInit).signal?.addEventListener('abort', () =>
            rej(Object.assign(new Error('a'), { name: 'AbortError' })),
          ),
        ),
    );
    const { error } = (await settle(
      run({ timeoutMs: 20_000, budgetMs: 2000 }),
    )) as { error: AiProviderError };
    expect(error.kind).toBe('TIMEOUT');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('el log no incluye el cuerpo de la respuesta', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    fetchMock.mockImplementation(() => res(503, 'SECRETO matrícula 1234'));
    await settle(run({ maxAttempts: 1 }));
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/SECRETO|1234/);
    expect(JSON.stringify(warn.mock.calls)).toContain('UNAVAILABLE');
  });
});
